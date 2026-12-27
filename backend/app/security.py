import base64, hashlib, hmac, json, time, secrets
from fastapi import Header, HTTPException
from .config import JWT_SECRET
def hash_password(password: str) -> str:
    salt=secrets.token_bytes(16)
    digest=hashlib.pbkdf2_hmac("sha256",password.encode(),salt,310000)
    return base64.b64encode(salt+digest).decode()
def verify_password(password: str, encoded: str) -> bool:
    try:
        raw=base64.b64decode(encoded); salt,expected=raw[:16],raw[16:]
        actual=hashlib.pbkdf2_hmac("sha256",password.encode(),salt,310000)
        return hmac.compare_digest(actual,expected)
    except Exception: return False
def issue_token(user_id: str) -> str:
    payload={"sub":user_id,"iat":int(time.time()),"exp":int(time.time())+86400*30}
    body=base64.urlsafe_b64encode(json.dumps(payload,separators=(",",":")).encode()).decode().rstrip("=")
    sig=hmac.new(JWT_SECRET.encode(),body.encode(),hashlib.sha256).hexdigest()
    return body+"."+sig
def decode_token(token: str) -> str:
    try:
        body,sig=token.split(".",1)
        expected=hmac.new(JWT_SECRET.encode(),body.encode(),hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig,expected): raise ValueError()
        p=json.loads(base64.urlsafe_b64decode(body+"="*(-len(body)%4)))
        if p["exp"]<time.time(): raise ValueError()
        return p["sub"]
    except Exception: raise HTTPException(401,"Invalid or expired bearer token")
def current_user_id(authorization: str|None=Header(default=None)) -> str:
    if not authorization or not authorization.startswith("Bearer "): raise HTTPException(401,"Bearer token required")
    return decode_token(authorization[7:])
