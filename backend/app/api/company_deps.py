from fastapi import Header, HTTPException

def get_company_key(
    x_company_key: str = Header(None)
):
    if not x_company_key:
        raise HTTPException(
            status_code=400,
            detail="Company key missing"
        )

    return x_company_key