"""Commands: serve | pair <phone name> | devices | revoke <id>"""
import os
import sys

from .devices import CODE_MINUTES, Devices


def main(args):
    devices = Devices(os.environ.get("DATA_DIR", "./data"))
    cmd = args[0] if args else ""
    if cmd == "serve":
        import uvicorn

        from .app import create_app
        # access log is off: not even request addresses are recorded
        uvicorn.run(create_app(devices), host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8080")), access_log=False)
    elif cmd == "pair" and len(args) > 1:
        print(f"Code for {' '.join(args[1:])}: {devices.new_code(' '.join(args[1:]))}   (works once, for {CODE_MINUTES} minutes)")
    elif cmd == "devices":
        for device_id, (name, since) in devices.list().items():
            print(device_id, since, name)
    elif cmd == "revoke" and len(args) == 2:
        print("Removed" if devices.revoke(args[1]) else "No such phone")
    else:
        print(__doc__)
        return 2
    return 0


sys.exit(main(sys.argv[1:]))
