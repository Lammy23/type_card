"""Exports the skull from the Z-Anatomy atlas as one GLB, one mesh per bone.

Run through tools/build-skull-deck.mjs, or by hand:

    blender -b --factory-startup --disable-autoexec model_sources/z-anatomy/Startup.blend \
        --python tools/models/export-skull.py -- <out.glb>

--disable-autoexec matters: the atlas carries scripts of its own, and nothing
here needs them.

Each bone leaves as a mesh in world space, named by a short id, with the
atlas's own name kept in the glTF extras. Paired bones stay separate (the set
points one item at both). The teeth are joined into two meshes that are only
ever scenery.
"""

import sys

import bpy
from mathutils import Vector

out = sys.argv[sys.argv.index("--") + 1]

# id in the GLB -> name in the atlas
BONES = {
    "frontal": "Frontal bone",
    "parietal-l": "Parietal bone.l",
    "parietal-r": "Parietal bone.r",
    "temporal-l": "Temporal bone.l",
    "temporal-r": "Temporal bone.r",
    "occipital": "Occipital bone",
    "sphenoid": "Sphenoid bone",
    "ethmoid": "Ethmoid bone",
    "nasal-l": "Nasal bone.l",
    "nasal-r": "Nasal bone.r",
    "lacrimal-l": "Lacrimal bone.l",
    "lacrimal-r": "Lacrimal bone.r",
    "zygomatic-l": "Zygomatic bone.l",
    "zygomatic-r": "Zygomatic bone.r",
    "maxilla-l": "Maxilla.l",
    "maxilla-r": "Maxilla.r",
    "palatine-l": "Palatine bone.l",
    "palatine-r": "Palatine bone.r",
    "concha-l": "Inferior nasal concha bone.l",
    "concha-r": "Inferior nasal concha bone.r",
    "vomer": "Vomer",
    "mandible": "Mandible",
}
TEETH = {"teeth-upper": "Upper ", "teeth-lower": "Lower "}

depsgraph = bpy.context.evaluated_depsgraph_get()
stage = bpy.data.collections.new("typecard-export")
bpy.context.scene.collection.children.link(stage)


def baked(source):
    """The object's mesh with its modifiers applied, moved into world space."""
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(depsgraph), depsgraph=depsgraph)
    mesh.transform(source.matrix_world)
    return mesh


def add(name, mesh, atlas_name):
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj["atlas_name"] = atlas_name
    stage.objects.link(obj)
    return obj


made = []
for name, atlas_name in BONES.items():
    source = bpy.data.objects.get(atlas_name)
    if source is None or source.type != "MESH" or not source.data.polygons:
        raise SystemExit(f"TYPECARD ERROR: the atlas has no mesh named {atlas_name!r}")
    made.append(add(name, baked(source), atlas_name))

for name, prefix in TEETH.items():
    teeth = [
        obj
        for obj in bpy.data.objects
        if obj.type == "MESH" and obj.data.polygons and obj.name.startswith(prefix)
        and "Teeth" in {c.name for c in obj.users_collection}
    ]
    if not teeth:
        raise SystemExit(f"TYPECARD ERROR: no teeth found for {name}")
    parts = [add(f"{name}-part", baked(tooth), tooth.name) for tooth in teeth]
    with bpy.context.temp_override(active_object=parts[0], selected_editable_objects=parts, selected_objects=parts):
        bpy.ops.object.join()
    parts[0].name = name
    parts[0]["atlas_name"] = f"{len(teeth)} teeth"
    made.append(parts[0])

# Centre the skull on the origin, so the app can turn it about its middle.
corners = [obj.matrix_world @ Vector(corner) for obj in made for corner in obj.bound_box]
low = Vector(min(c[i] for c in corners) for i in range(3))
high = Vector(max(c[i] for c in corners) for i in range(3))
centre = (low + high) / 2
for obj in made:
    obj.data.transform(__import__("mathutils").Matrix.Translation(-centre))

bpy.ops.object.select_all(action="DESELECT")
for obj in made:
    obj.select_set(True)
bpy.context.view_layer.objects.active = made[0]

bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_apply=False,
    export_yup=True,
    export_materials="NONE",
    export_texcoords=False,
    export_normals=True,
    export_extras=True,
    export_animations=False,
    export_skins=False,
    export_morph=False,
    export_cameras=False,
    export_lights=False,
)

triangles = sum(sum(len(p.vertices) - 2 for p in obj.data.polygons) for obj in made)
size = high - low
print(f"TYPECARD OK: {len(made)} meshes, {triangles} triangles, {size.x:.3f} x {size.y:.3f} x {size.z:.3f} m")
