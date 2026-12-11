# Clearer control names (owner, 2026-12-09)

Some editor controls are named after what they do in code, not what the artist sees ("Scale" on a frame changes the
wood's grain, not the artwork). Rename them so they explain themselves; the guide then needs fewer words.

**For Claude Code:** only the visible label and its `aria-label` change (accessible name = visible words, Q135), plus
end labels where listed (`SliderRow`'s end labels, as Floor › Tone). Every value, min / max / step, unit, handler,
stored field and condition stays exactly as today. American English. Update the guide in the same PR (CLAUDE.md).
Design: canvas artboard **Clearer names** (`designs/clearer-names.dc.html`).

## Wall view › How it hangs › Frame  (`PresentationSection.tsx`)

| Today | New label | End labels | What it really does |
|---|---|---|---|
| Size | **Frame width** | | width of the molding around the work (cm) |
| Thickness | **Frame depth** | | how far the frame stands out from the wall (cm) |
| Scale (wood) | **Texture size** | Fine · Large | size of the wood texture |
| Rotation (wood) | **Texture direction** | | turns the wood texture (°) |
| Details (wood) | **Texture depth** | Subtle · Deep | how deep the texture looks (normal map strength) |
| Roughness (wood and plastic) | **Finish** | Glossy · Matte | how shiny the frame is (owner: few people know "roughness"); left = shiny, as today |
| Paint (wood) | **Paint the wood** | | unchanged behavior: the texture still shows through the paint |

Order in the wood frame: Material, Corner, Frame width, Frame depth, then a caption **WOOD TEXTURE** over Paint the
wood, Texture size, Texture direction, Texture depth, Finish. (Size and depth first: they change the work's look most.)

## Wall view › How it hangs › Passepartout, Paper border, Support

| Card | Today | New |
|---|---|---|
| Passepartout | Size / Thickness | **Mat width** / **Mat depth** |
| Paper border | Size | **Border width** |
| Support | Thickness | **Depth from the wall** |

## Wall view › Text

| Today | New |
|---|---|
| Border offset (cm) | **Gap to the border (cm)** |
| Monogram › Offset (cm) | **Distance from the edge (cm)** (Q-G14) |

## Wall view › Video and Sound

| Today | New |
|---|---|
| Video › Proximity distance | **Plays within** (Q-G15: it plays while the visitor is closer than this) |
| Video › Sound distance | **Heard from** (as Sound) |
| Sound › Distance | **Heard from** |

## 3D editor › Lighting  (`LightingPanel.tsx`)

| Today | New | Note |
|---|---|---|
| Plafond intensity | **Recessed lights brightness** | "Plafond" is not English |
| Plafond angle | **Recessed lights beam width** | Narrow · Wide |
| Plafond distance | **Recessed lights reach** | as track lamps' Light reach |
| Track lamps › Angle | **Beam width** | Narrow · Wide |
| Sky rotation | **Daylight direction** | turns the sky light (°) |
| Ambient intensity | **Ambient light** | |
| Shadows › Blur / Spread / Tightness / Direction | **Edge softness** (Sharp · Soft) / **Softer with depth** (Less · More) / **Darkness** (Light · Dark) / **Falls** (Below · All around) | Q-G13; unbaked spaces only |

## 3D editor › Floor  (`FloorPanel.tsx`) and Floor plan

| Today | New | End labels |
|---|---|---|
| Tile scale | **Pattern size** | Small · Large |
| Floor details | **Texture depth** | Subtle · Deep |
| Reflectiveness | **Shine** | Matte · Glossy |
| Floor plan › Raised (stacked objects only) | **Gap** (Q-G16) | |

Not renamed (clear enough): Brightness, Light reach, Turn, Position along the track, Board width, Shift across / along,
Field of view, Eye level, Across, Depth (benches), Rotation of an artwork.

**Owner (2026-12-09): "Texture"**, not "Grain", for the frame's wood.
