# Asset credits

All external assets are from [Poly Haven](https://polyhaven.com) and are licensed **CC0 1.0** (public domain). No attribution is required; it is recorded here anyway.

Rebuild them with `node tools/fetch_assets.mjs` and `node tools/fetch_textures.mjs` (lists: `assets/models.json`, `assets/textures.json`).

## Models (`public/assets/models/*.glb`, glTF 1k → WebP textures, Draco geometry)

| File | Asset | Authors | Source |
|---|---|---|---|
| `modern_coffee_table_01.glb` | Modern Coffee Table 01 | Amin | https://polyhaven.com/a/modern_coffee_table_01 |
| `modern_arm_chair_01.glb` | Modern Arm Chair 01 | Vibrant Nordic | https://polyhaven.com/a/modern_arm_chair_01 |
| `potted_plant_01.glb` | Potted Plant 01 | Rico Cilliers | https://polyhaven.com/a/potted_plant_01 |
| `potted_plant_02.glb` | Potted Plant 02 | Rico Cilliers | https://polyhaven.com/a/potted_plant_02 |
| `potted_plant_04.glb` | Potted Plant 04 | James Ray Cock | https://polyhaven.com/a/potted_plant_04 |
| `side_table_01.glb` | Side Table 01 | James Ray Cock | https://polyhaven.com/a/side_table_01 |
| `dining_chair_02.glb` | Dining Chair 02 | James Ray Cock | https://polyhaven.com/a/dining_chair_02 |
| `bar_chair_round_01.glb` | Bar Chair Round 01 | Dairon Sanchez | https://polyhaven.com/a/bar_chair_round_01 |
| `ceramic_vase_01.glb` | Ceramic Vase 01 | James Ray Cock | https://polyhaven.com/a/ceramic_vase_01 |
| `ceramic_vase_03.glb` | Ceramic Vase 03 | James Ray Cock | https://polyhaven.com/a/ceramic_vase_03 |
| `book_encyclopedia_set_01.glb` | Book Encyclopedia Set 01 | John Malcolm | https://polyhaven.com/a/book_encyclopedia_set_01 |
| `wooden_bowl_01.glb` | Wooden Bowl 01 | Oliver Harries | https://polyhaven.com/a/wooden_bowl_01 |
| `modern_ceiling_lamp_01.glb` | Modern Ceiling Lamp 01 | James Ray Cock | https://polyhaven.com/a/modern_ceiling_lamp_01 |

## Owner's tile photo

`public/assets/textures/woodtile_map.webp` (material `woodTile`): the owner's wood-look tile image, warmed slightly, turned to vertical grain, three planks per repeat (0.74 × 1.20 m). Source and licence not recorded.

`public/assets/textures/pulpis_map.webp` (material `pulpis`): CL KER Pulpis Beige Matt 60 × 120, cut from the owner's shop photo, rectified, lighting evened; four 60 × 120 faces per 1.2 × 2.4 m repeat. Source and licence not recorded.

## Scanned maps (`public/assets/textures/<set>_map.webp` colour, `_nor.webp`, `_rough.webp`, 1k; colour re-scaled to the procedural map's mean, none for `boucle`)

| Texture set | Asset | Authors | Source |
|---|---|---|---|
| `plaster` | White Plaster 02 | Rob Tuytel | https://polyhaven.com/a/white_plaster_02 |
| `boucle` | Wool Boucle | colormass, Rico Cilliers | https://polyhaven.com/a/wool_boucle |
| `linen` | Rough Linen | colormass, Rico Cilliers | https://polyhaven.com/a/rough_linen |
| `velvet` | Velour Velvet | colormass, Rico Cilliers | https://polyhaven.com/a/velour_velvet |
| `micro` | Smooth Concrete Floor | Dimitrios Savva | https://polyhaven.com/a/smooth_concrete_floor |
| `wood` | Oak Veneer 01 | Jenelle van Heerden | https://polyhaven.com/a/oak_veneer_01 |
| `trav` | Marble 01 | Rob Tuytel | https://polyhaven.com/a/marble_01 |
| `oak` | Wood Floor | Dimitrios Savva | https://polyhaven.com/a/wood_floor |
| `deck` | Wood Floor Deck | Dimitrios Savva | https://polyhaven.com/a/wood_floor_deck |
| `wool` | Polar Fleece | colormass, Rico Cilliers | https://polyhaven.com/a/polar_fleece |

`public/assets/textures/linBeige_{map,nor,rough}.webp` (material `linBeige`): Pamesa RLV.LIN BEIGE MT 60 × 120, built by `tools/make_lin_beige.py` from the product face photo at https://www.ceramica.ge/assortment/product-c4ba31a3 (chosen by the owner); one tile per 0.60 × 1.20 m repeat, normal and roughness maps made from the rib layout. Licence not recorded.

`public/assets/textures/oregon{Cream,Groove}_{map,nor,rough}.webp` (materials `oregonCream`, `oregonGroove`): KERATILE Oregon Cream MT and Oregon Groove Cream 60 × 120, built by `tools/make_oregon.py` from the owner's own showroom photo (clean areas quilted into two 60 × 120 tiles; colour balanced against the white price card; groove spacing about 7.5 mm, estimated from the photo). Product design belongs to Keratile; licence not recorded.

## Generated bathroom models (`public/assets/bath/`)

`tub.glb`, `wc.glb`, `vanity.glb`: generated with Higgsfield (Meshy v7 image-to-3D) from generated studio images / the owner's tub photo, 2026-11-30.

## Draco decoder (`public/draco/`)

Copied from `three/examples/jsm/libs/draco/gltf/` (Apache-2.0, Google).
