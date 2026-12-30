"""One bounded CSV contract shared by legacy and Case Vitals uploads."""
import csv
import io
import math

from fastapi import HTTPException

REQUIRED_HEADERS = {"hr", "bpSys", "bpDia", "resp", "temp", "spo2"}


def validate_vitals_csv(contents: bytes, *, max_rows: int = 1000) -> bytes:
    try:
        # Spreadsheet-generated UTF-8 BOM is encoding metadata, not a header name.
        text = contents.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="CSV file must be UTF-8 encoded.") from None

    try:
        reader = csv.DictReader(io.StringIO(text, newline=""), strict=True)
        headers = reader.fieldnames
        if not headers:
            raise HTTPException(status_code=400, detail="CSV file is empty or missing headers.")
        if any(not header.strip() for header in headers) or len(set(headers)) != len(headers):
            raise HTTPException(status_code=400, detail="CSV headers must be unique and non-empty.")
        if not REQUIRED_HEADERS.issubset(headers):
            raise HTTPException(status_code=400, detail="Missing required CSV headers.")

        rows = []
        for index, row in enumerate(reader, start=1):
            if index > max_rows:
                raise HTTPException(status_code=400, detail="CSV contains too many rows.")
            # DictReader otherwise silently fills short rows with None, or stores
            # surplus cells under a None key that DictWriter cannot serialize.
            if None in row or any(value is None for value in row.values()):
                raise HTTPException(status_code=400, detail="CSV row must match the header column count.")
            for header in REQUIRED_HEADERS:
                raw = row[header].strip()
                if not raw:
                    raise HTTPException(status_code=400, detail=f"Empty value found for {header}.")
                try:
                    value = float(raw)
                except ValueError:
                    raise HTTPException(status_code=400, detail=f"Invalid numeric data for {header}.") from None
                if not math.isfinite(value):
                    raise HTTPException(status_code=400, detail=f"Invalid numeric data for {header}.")
            rows.append(row)

        if not rows:
            raise HTTPException(status_code=400, detail="CSV file has no data rows.")
        output = io.StringIO(newline="")
        writer = csv.DictWriter(output, fieldnames=headers)
        writer.writeheader()
        writer.writerows(rows)
        return output.getvalue().encode("utf-8")
    except csv.Error:
        raise HTTPException(status_code=400, detail="Malformed CSV data.") from None
