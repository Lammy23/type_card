"""Exports chosen meshes of a .blend as one GLB, one mesh per part.

Run through tools/build-anatomy-decks.mjs, or by hand:

    blender -b --factory-startup --disable-autoexec <file.blend> \
        --python tools/models/export-parts.py -- <spec.json> <out.glb>

--disable-autoexec matters: the Z-Anatomy atlas carries scripts of its own,
and nothing here needs them.

The spec says what to take:

    { "parts": [ { "id": "frontal", "meshes": ["Frontal bone"] },
                 { "id": "ribs", "meshes": ["First rib.l", "First rib.r", ...] },
                 { "id": "teeth-upper", "startswith": "Upper ", "collection": "Teeth" } ],
      "max_triangles": 2500,     optional: thin any source mesh that has more
      "fingers_up": true }       optional: turn the model half round, front to back axis

Each part leaves as one mesh in world space, named by its id, with the names
it came from kept in the glTF extras. A part made of several meshes has them
joined. The whole export is centred on the origin.
"""

import json
import math
import sys

import bpy
from mathutils import Matrix, Vector

spec_path, out = sys.argv[sys.argv.index("--") + 1 :][:2]
with open(spec_path, encoding="utf-8") as handle:
    spec = json.load(handle)

depsgraph = bpy.context.evaluated_depsgraph_get()
stage = bpy.data.collections.new("typecard-export")
bpy.context.scene.collection.children.link(stage)
cap = spec.get("max_triangles")


def fail(message):
    raise SystemExit(f"TYPECARD ERROR: {message}")


def triangles(mesh):
    return sum(len(polygon.vertices) - 2 for polygon in mesh.polygons)


def baked(source):
    """The object's mesh with its modifiers applied, moved into world space."""
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(depsgraph), depsgraph=depsgraph)
    mesh.transform(source.matrix_world)
    return mesh


def staged(name, mesh):
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    stage.objects.link(obj)
    return obj


def thinned(obj):
    """Cut a heavy mesh down to the cap. A whole skeleton does not need every rib at full detail."""
    count = triangles(obj.data)
    if not cap or count <= cap:
        return obj
    modifier = obj.modifiers.new("thin", "DECIMATE")
    modifier.ratio = cap / count
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.clear()
    obj.data = mesh
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    return obj


def sources_of(part):
    if "meshes" in part:
        found = []
        for name in part["meshes"]:
            source = bpy.data.objects.get(name)
            if source is None or source.type != "MESH" or not source.data.polygons:
                fail(f"part {part['id']!r}: the file has no mesh named {name!r}")
            found.append(source)
        return found
    prefix, collection = part["startswith"], part.get("collection")
    found = [
        obj
        for obj in bpy.data.objects
        if obj.type == "MESH" and obj.data.polygons and obj.name.startswith(prefix)
        and (collection is None or collection in {c.name for c in obj.users_collection})
    ]
    if not found:
        fail(f"part {part['id']!r}: no mesh starts with {prefix!r}")
    return found


made = []
for part in spec["parts"]:
    sources = sources_of(part)
    pieces = [thinned(staged(f"{part['id']}-piece", baked(source))) for source in sources]
    if len(pieces) > 1:
        with bpy.context.temp_override(active_object=pieces[0], selected_editable_objects=pieces, selected_objects=pieces):
            bpy.ops.object.join()
    whole = pieces[0]
    whole.name = part["id"]
    whole["atlas_name"] = sources[0].name if len(sources) == 1 else f"{len(sources)} meshes, from {sources[0].name}"
    made.append(whole)

if spec.get("fingers_up"):
    # Half a turn about the front-to-back axis: a hanging hand becomes a raised one.
    turn = Matrix.Rotation(math.pi, 4, "Y")
    for obj in made:
        obj.data.transform(turn)

# Centre the export on the origin, so the app can turn it about its middle.
corners = [obj.matrix_world @ Vector(corner) for obj in made for corner in obj.bound_box]
low = Vector(min(c[i] for c in corners) for i in range(3))
high = Vector(max(c[i] for c in corners) for i in range(3))
shift = Matrix.Translation(-(low + high) / 2)
for obj in made:
    obj.data.transform(shift)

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

size = high - low
total = sum(triangles(obj.data) for obj in made)
print(f"TYPECARD OK: {len(made)} meshes, {total} triangles, {size.x:.3f} x {size.y:.3f} x {size.z:.3f} m")
