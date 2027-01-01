"""Reject ambiguous CSV before either Vitals upload path writes to storage."""
import csv
import importlib
import io
from unittest.mock import Mock

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from api.case_router import _validate_vitals_csv
from core.auth import CurrentUser, get_current_user
from core.rate_limit import upload_vitals_limiter

HEADER = 'hr,bpSys,bpDia,resp,temp,spo2'
ROW = '80,120,80,16,36.5,98'
BAD_CSV = [
    HEADER + '\n80,120,80,16,36.5\n',
    HEADER + '\n' + ROW + ',extra\n',
    HEADER + ',hr\n' + ROW + ',90\n',
    HEADER + ',\n' + ROW + ',extra\n',
    HEADER + ', \n' + ROW + ',extra\n',
    HEADER + '\n"80,120,80,16,36.5,98\n',
    HEADER + '\n' + ROW + '\n80,120\n',
    HEADER + ',note,note\n' + ROW + ',first,last\n',
]


@pytest.mark.parametrize('text', BAD_CSV, ids=['short-row', 'long-row', 'duplicate-vital',
    'empty-header', 'blank-header', 'unclosed-quote', 'bad-later-row', 'duplicate-extra-header'])
def test_case_validator_rejects_ambiguous_csv(text):
    with pytest.raises(HTTPException) as error:
        _validate_vitals_csv(text.encode())
    assert error.value.status_code == 400


def test_case_validator_accepts_utf8_bom_and_preserves_optional_columns():
    normalized = _validate_vitals_csv(('\ufeff' + HEADER + ',note\r\n' + ROW + ',"synthetic, sample"\r\n').encode())
    rows = list(csv.DictReader(io.StringIO(normalized.decode())))
    assert rows == [dict(zip(HEADER.split(','), ROW.split(',')), note='synthetic, sample')]


@pytest.fixture
def uploads(monkeypatch):
    medical = importlib.import_module('api.router')
    cases = importlib.import_module('api.case_router')
    app = FastAPI()
    app.include_router(medical.router, prefix='/api/v1')
    app.include_router(cases.case_router, prefix='/api/v1')
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        user_id='123e4567-e89b-12d3-a456-426614174000')
    legacy_save = Mock()
    case_save = Mock()
    monkeypatch.setattr('services.supabase_client.upload_user_vitals', legacy_save)
    monkeypatch.setattr(cases, 'upload_case_vitals', case_save)
    upload_vitals_limiter.history.clear()
    yield TestClient(app, raise_server_exceptions=False), legacy_save, case_save
    upload_vitals_limiter.history.clear()


@pytest.mark.parametrize('endpoint', ['/upload-vitals', '/cases/MM-A1B2C3D4/vitals'])
@pytest.mark.parametrize('text', BAD_CSV, ids=['short-row', 'long-row', 'duplicate-vital',
    'empty-header', 'blank-header', 'unclosed-quote', 'bad-later-row', 'duplicate-extra-header'])
def test_both_uploads_return_400_without_saving(uploads, endpoint, text):
    client, legacy_save, case_save = uploads
    response = client.post('/api/v1' + endpoint, files={'file': ('synthetic.csv', text.encode(), 'text/csv')})
    assert response.status_code == 400
    legacy_save.assert_not_called()
    case_save.assert_not_called()


@pytest.mark.parametrize('endpoint', ['/upload-vitals', '/cases/MM-A1B2C3D4/vitals'])
@pytest.mark.parametrize('payload', [b'\xff', (HEADER + '\n').encode(),
    (HEADER + '\n80,120,80,16,36.5,NaN\n').encode(),
    (HEADER + '\n80,120,80,16,36.5,Infinity\n').encode()])
def test_existing_invalid_encoding_empty_and_nonfinite_rejections(uploads, endpoint, payload):
    client, legacy_save, case_save = uploads
    response = client.post('/api/v1' + endpoint, files={'file': ('synthetic.csv', payload, 'text/csv')})
    assert response.status_code == 400
    legacy_save.assert_not_called()
    case_save.assert_not_called()


@pytest.mark.parametrize('endpoint', ['/upload-vitals', '/cases/MM-A1B2C3D4/vitals'])
@pytest.mark.parametrize('bom', ['', '\ufeff'])
def test_valid_csv_is_saved_once_with_values_and_metadata(uploads, endpoint, bom):
    client, legacy_save, case_save = uploads
    text = bom + HEADER + ',note\r\n' + ROW + ',"synthetic, sample"\r\n'
    response = client.post('/api/v1' + endpoint, files={'file': ('synthetic.csv', text.encode(), 'text/csv')})
    assert response.status_code == 200
    save, other = (legacy_save, case_save) if endpoint == '/upload-vitals' else (case_save, legacy_save)
    save.assert_called_once()
    other.assert_not_called()
    normalized = save.call_args.args[-1]
    rows = list(csv.DictReader(io.StringIO(normalized.decode())))
    assert rows[0]['hr'] == '80'
    assert rows[0]['note'] == 'synthetic, sample'


@pytest.mark.parametrize('endpoint', ['/upload-vitals', '/cases/MM-A1B2C3D4/vitals'])
def test_row_limit_is_enforced_before_save(uploads, monkeypatch, endpoint):
    client, legacy_save, case_save = uploads
    monkeypatch.setenv('MAX_VITALS_ROWS', '1')
    monkeypatch.setattr('api.case_router._MAX_VITALS_ROWS', 1)
    response = client.post('/api/v1' + endpoint, files={'file': ('synthetic.csv',
        (HEADER + '\n' + ROW + '\n' + ROW + '\n').encode(), 'text/csv')})
    assert response.status_code == 400
    legacy_save.assert_not_called()
    case_save.assert_not_called()
