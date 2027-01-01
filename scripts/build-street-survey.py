"""Turn read-city-survey.py output into a public, schematic terrain SVG.

Only surface geometry is exported. Raw signs and the world snapshot stay private.
Usage: python scripts/build-street-survey.py SURVEY_JSON
"""
import json
from pathlib import Path
import sys


def outline(cells):
    edges = {}
    for x, z in cells:
        for neighbor, start, end in [
            ((x, z - 1), (x, z), (x + 1, z)),
            ((x + 1, z), (x + 1, z), (x + 1, z + 1)),
            ((x, z + 1), (x + 1, z + 1), (x, z + 1)),
            ((x - 1, z), (x, z + 1), (x, z)),
        ]:
            if neighbor not in cells:
                edges.setdefault(start, []).append(end)
    paths = []
    while edges:
        start = next(iter(edges))
        points = [start]
        current = start
        while True:
            choices = edges[current]
            following = choices.pop()
            if not choices:
                del edges[current]
            current = following
            if current == start:
                break
            points.append(current)
        # Remove collinear vertices, preserving Minecraft's real block grid.
        points = [point for i, point in enumerate(points) if
                  (point[0] - points[i - 1][0]) * (points[(i + 1) % len(points)][1] - point[1]) !=
                  (point[1] - points[i - 1][1]) * (points[(i + 1) % len(points)][0] - point[0])]
        if len(points) >= 3:
            paths.append("M" + "L".join(f"{x},{z}" for x, z in points) + "Z")
    return "".join(paths)


def main():
    survey = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    x0, z0, x1, z1 = survey["bounds"]
    land, green, paths = set(), set(), set()
    for iz, row in enumerate(survey["surface"]):
        for ix, cell in enumerate(row):
            if not cell:
                continue
            height, name, ground_y, ground = cell
            if height < 62 or any(token in name for token in ["water", "kelp", "seagrass", "bubble_column", "air"]):
                continue
            # Floating planning outlines and railway wires are not islands.
            if name in ["rail", "powered_rail", "red_wool", "light_blue_wool", "torch"]:
                continue
            point = (ix + x0, iz + z0)
            land.add(point)
            if any(token in name for token in ["leaves", "grass", "moss", "podzol", "azalea", "wheat", "potato", "carrot", "beetroot", "flower", "fern", "petals"]):
                green.add(point)
            if (ground == "dirt_path" or (ground in ["smooth_stone", "smooth_stone_slab", "oak_planks", "oak_slab"] and ground_y < 73)):
                paths.add(point)
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} {z0} {x1-x0} {z1-z0}">
<title>Береговая линия, озеленение и покрытия центральных островов</title>
<desc>Схематичная основа по поверхностным блокам мира, сверенная с BlueMap. Север сверху. Один блок — одна единица.</desc>
<path fill="#304336" stroke="#617361" stroke-width="0.5" fill-rule="evenodd" d="{outline(land)}"/>
<path fill="#3d5940" fill-rule="evenodd" d="{outline(green)}"/>
<path fill="#65705b" fill-rule="evenodd" d="{outline(paths)}"/>
</svg>'''
    output = Path(__file__).resolve().parents[1] / "docs/_assets/streets/terrain.svg"
    output.write_text(svg, encoding="utf-8")
    print(f"Wrote terrain.svg ({len(svg):,} characters); raw signs omitted")


if __name__ == "__main__":
    main()
