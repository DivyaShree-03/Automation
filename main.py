import logging
import sys
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import uvicorn

# Configure logging to stdout
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger("chatwoot_backend")

app = FastAPI(title="Chatwoot Minimal Local Backend")


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/webhook/chatwoot")
async def chatwoot_webhook(request: Request):
    try:
        data = await request.json()
    except Exception:
        data = {}

    # Extract event type
    event_type = data.get("event") or data.get("event_type")

    # Extract conversation ID
    conversation = data.get("conversation")
    if isinstance(conversation, dict):
        conversation_id = conversation.get("id")
    else:
        conversation_id = data.get("conversation_id")

    # Extract message details
    message_obj = data.get("message") if isinstance(data.get("message"), dict) else {}

    if "message_id" in data:
        message_id = data.get("message_id")
    elif "id" in message_obj:
        message_id = message_obj.get("id")
    else:
        message_id = data.get("id")

    message_type = data.get("message_type") or message_obj.get("message_type")
    message_text = data.get("content") or message_obj.get("content") or data.get("message_text") or data.get("text")

    # Log only specified fields
    logger.info(f"Event type: {event_type}")
    logger.info(f"Conversation ID: {conversation_id}")
    logger.info(f"Message ID: {message_id}")
    logger.info(f"Message type: {message_type}")
    logger.info(f"Message text: {message_text}")

    return JSONResponse(status_code=200, content={"status": "ok"})


if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
