# Blender runs this:  blender -b --factory-startup -P blend/tess/blender_main.py -- job.json
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from tess import scene
scene.main(json.load(open(sys.argv[sys.argv.index("--") + 1])))
