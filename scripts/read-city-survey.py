"""Read a local Anvil snapshot; never connects to or writes to a Minecraft server.

Usage: python scripts/read-city-survey.py REGION_DIRECTORY OUTPUT_JSON
The raw output is for private surveying, not publication (signs may be unrelated).
"""
import gzip
import io
import json
import math
from pathlib import Path
import struct
import sys
import zlib


class NBT:
    def __init__(self, data):
        self.stream = io.BytesIO(data)

    def number(self, code):
        return struct.unpack(">" + code, self.stream.read(struct.calcsize(code)))[0]

    def string(self):
        return self.stream.read(self.number("H")).decode("utf-8", "replace")

    def value(self, tag):
        if tag in range(1, 7):
            return self.number({1: "b", 2: "h", 3: "i", 4: "q", 5: "f", 6: "d"}[tag])
        if tag == 7:
            return self.stream.read(self.number("i"))
        if tag == 8:
            return self.string()
        if tag == 9:
            subtype, count = self.number("B"), self.number("i")
            return [self.value(subtype) for _ in range(count)]
        if tag == 10:
            result = {}
            while True:
                subtype = self.number("B")
                if not subtype:
                    return result
                name = self.string()
                result[name] = self.value(subtype)
        if tag in (11, 12):
            return [self.number("i" if tag == 11 else "q") for _ in range(self.number("i"))]
        raise ValueError(f"Unknown NBT tag {tag}")

    def root(self):
        tag = self.number("B")
        self.string()
        return self.value(tag)


def packed(data, index, bits):
    per_long = 64 // bits
    return (data[index // per_long] >> ((index % per_long) * bits)) & ((1 << bits) - 1)


def chunks(region_dir):
    for file in Path(region_dir).glob("r.*.*.mca"):
        data = file.read_bytes()
        for offset in range(1024):
            sector = int.from_bytes(data[offset * 4:offset * 4 + 3], "big")
            if not sector:
                continue
            start = sector * 4096
            length = int.from_bytes(data[start:start + 4], "big")
            mode, payload = data[start + 4], data[start + 5:start + 4 + length]
            if mode == 1:
                payload = gzip.decompress(payload)
            elif mode == 2:
                payload = zlib.decompress(payload)
            elif mode != 3:
                raise ValueError(f"Unsupported compression: {mode}")
            yield NBT(payload).root()


def block(sections, x, y, z):
    section = sections.get(y // 16)
    if not section:
        return "air"
    state = section.get("block_states", {})
    palette = state.get("palette", [{"Name": "minecraft:air"}])
    index = 0 if len(palette) == 1 else packed(state["data"], (y % 16) * 256 + z * 16 + x, max(4, (len(palette) - 1).bit_length()))
    entry = palette[index]
    name = entry if isinstance(entry, str) else entry.get("Name", entry.get("id", entry.get("name", entry.get("", "minecraft:air"))))
    return name.removeprefix("minecraft:")


def main():
    region_dir, output = sys.argv[1:]
    bounds = [-200, -360, 220, 230]
    width, depth = bounds[2] - bounds[0], bounds[3] - bounds[1]
    surface = [[None] * width for _ in range(depth)]
    signs = []
    for chunk in chunks(region_dir):
        cx, cz = chunk["xPos"] * 16, chunk["zPos"] * 16
        if cx >= bounds[2] or cx + 16 <= bounds[0] or cz >= bounds[3] or cz + 16 <= bounds[1]:
            continue
        for entity in chunk.get("block_entities", []):
            if "sign" in entity.get("id", ""):
                signs.append({k: entity[k] for k in ["x", "y", "z", "front_text", "back_text"] if k in entity})
        sections = {section["Y"]: section for section in chunk.get("sections", [])}
        heights = chunk.get("Heightmaps", {}).get("WORLD_SURFACE", [])
        if not heights:
            continue
        for z in range(16):
            for x in range(16):
                wx, wz = cx + x, cz + z
                if not (bounds[0] <= wx < bounds[2] and bounds[1] <= wz < bounds[3]):
                    continue
                y = packed(heights, z * 16 + x, 9) - 65
                top = block(sections, x, y, z)
                # Keep the surface plus the first solid block below decorations.
                ground_y = y
                while ground_y > 60:
                    ground = block(sections, x, ground_y, z)
                    if not any(word in ground for word in ["air", "leaves", "_log", "_wood", "flower", "grass", "fern", "vine", "sign", "torch", "lantern", "chain", "button", "carpet", "mushroom", "azalea", "bamboo", "snow", "rail", "pressure_plate", "tulip", "daisy", "poppy", "dandelion", "sapling", "bush", "petals", "roots", "candle", "fence", "wall", "iron_bars"]):
                        break
                    if ground == "grass_block":
                        break
                    ground_y -= 1
                surface[wz - bounds[1]][wx - bounds[0]] = [y, top, ground_y, block(sections, x, ground_y, z)]
    Path(output).write_text(json.dumps({"bounds": bounds, "signs": signs, "surface": surface}, ensure_ascii=False), encoding="utf-8")
    print(f"Read {len(signs)} signs and {width} x {depth} surface columns")


if __name__ == "__main__":
    main()
