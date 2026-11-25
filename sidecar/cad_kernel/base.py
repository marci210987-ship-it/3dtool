# -*- coding: utf-8 -*-
"""Schnittstelle für austauschbare CAD-Kerne (aktuell FreeCAD/OCCT, perspektivisch build123d)."""

from __future__ import annotations

from typing import Protocol, runtime_checkable


@runtime_checkable
class CadKernel(Protocol):
    def start(self, timeout: float = 180.0) -> dict: ...

    def request(self, payload: dict, timeout: float = 1200.0) -> dict: ...

    def close(self) -> None: ...
