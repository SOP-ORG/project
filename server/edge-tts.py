"""Read one UTF-8 JSON request on stdin; write only MP3 bytes to stdout."""
import asyncio
import json
import sys

import edge_tts


async def main():
    request = json.loads(sys.stdin.buffer.read().decode('utf-8'))
    communicate = edge_tts.Communicate(
        request['text'], request['voice'],
        rate=request.get('rate', '+0%'),
        pitch=request.get('pitch', '+0Hz'),
        volume=request.get('volume', '+0%'),
        connect_timeout=8, receive_timeout=20,
    )
    async for chunk in communicate.stream():
        if chunk['type'] == 'audio':
            sys.stdout.buffer.write(chunk['data'])


if __name__ == '__main__':
    asyncio.run(main())
