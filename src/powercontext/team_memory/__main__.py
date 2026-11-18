# Copyright (c) 2026 OceanBase.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
# http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

"""Run opted-in team memory automation using the configured Client identity."""

from __future__ import annotations

import argparse
import asyncio
import sqlite3
import sys
from pathlib import Path

from filelock import Timeout
from pydantic import ValidationError

from powercontext.client import PowerContextClient
from powercontext.client.settings import ClientSettings
from powercontext.team_memory.automation import run_cycle


async def _run(config_path: Path, state_path: Path, interval: float | None) -> int:
    settings = ClientSettings()
    async with PowerContextClient(
        settings.server_url,
        token=None if settings.api_token is None else settings.api_token.get_secret_value(),
        timeout=settings.timeout,
        allow_insecure_http=settings.allow_insecure_http,
    ) as client:
        while True:
            try:
                report = await run_cycle(client, config_path, state_path)
            except (OSError, sqlite3.Error, Timeout, ValidationError, ValueError):
                # Configuration errors may contain operator-supplied values.
                print("Could not open team memory configuration or progress.", file=sys.stderr)
                if interval is None:
                    return 1
            else:
                if report.publications or report.dreams:
                    print(
                        f"Experience publications: {report.publications}. Dream requests: {report.dreams}.", flush=True
                    )
                for failure in report.failures:
                    print(failure, file=sys.stderr, flush=True)
                if interval is None:
                    return int(bool(report.failures))
            if interval is not None:
                await asyncio.sleep(interval)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--interval", type=float, default=60.0, help="Seconds between passes.")
    parser.add_argument("--once", action="store_true", help="Run one pass for an external scheduler.")
    args = parser.parse_args()
    if not 0 < args.interval < float("inf"):
        parser.error("--interval must be finite and positive")
    try:
        return asyncio.run(_run(args.config, args.state, None if args.once else args.interval))
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
