"""Lists what is in a .blend: collections and the objects in them.

    blender -b --factory-startup --disable-autoexec <file.blend> --python tools/models/inspect.py -- [name filter]
"""
import sys
import bpy

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
needle = args[0].lower() if args else ""

print("TYPECARD objects:", len(bpy.data.objects), "meshes:", len(bpy.data.meshes), "collections:", len(bpy.data.collections))


def walk(collection, depth=0):
    name = collection.name
    kinds = {}
    for obj in collection.objects:
        kinds[obj.type] = kinds.get(obj.type, 0) + 1
    if depth <= 2 or (needle and needle in name.lower()):
        print("TYPECARD " + "  " * depth + f"[{name}] {kinds}")
    for child in collection.children:
        walk(child, depth + 1)


walk(bpy.context.scene.collection)

if needle:
    for obj in bpy.data.objects:
        if needle in obj.name.lower():
            users = [c.name for c in obj.users_collection]
            tris = sum(len(p.vertices) - 2 for p in obj.data.polygons) if obj.type == "MESH" else 0
            print(f"TYPECARD   {obj.type:6} {obj.name!r} in {users} parent={obj.parent.name if obj.parent else None} tris={tris}")
