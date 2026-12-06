"""The scene language without Blender:  python3 -m unittest discover -s blend/test"""
import os, sys, unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from tess import lang, color
from tess.lang import TessError

SCENE = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scenes", "first-sight-a.tess")).read()
CAM = "\ncam at=0,-1,0.4 look=0,0,0.1"


def errors(text):
    try:
        lang.load(text)
    except TessError as e:
        return str(e)
    return ""


class Parse(unittest.TestCase):
    def test_shot_a_loads(self):
        lines = lang.load(SCENE)
        by = {l.name: l for l in lines}
        self.assertEqual(by["quill"].v["at"], {"ref": "inkwell", "anchor": "mouth"})
        self.assertEqual(by["quill"].v["rot"], [-12.0, -27.0, 20.0])
        self.assertEqual(by["page"].v["rot"], [0.0, 0.0, -9.0])
        self.assertEqual(by["book2"].v["on"], {"ref": "book1", "anchor": "center"})
        self.assertEqual(by["stick"].v["group"], "candle")
        self.assertEqual(by["render"].v["samples"], 96)
        self.assertEqual(by["window"].v["bars"], [3.0, 4.0])          # a default, filled in

    def test_names_default_to_the_kind(self):
        names = [l.name for l in lang.load("book\nbook at=0.3,0" + CAM)]
        self.assertEqual(names[:2], ["book", "book2"])

    def test_colour_after_equals_is_not_a_comment(self):
        lines = lang.load("book color=#2c2a1c   # a dark one" + CAM)
        self.assertAlmostEqual(lines[0].v["color"][0], color.srgb("#2c2a1c")[0])


class Errors(unittest.TestCase):
    def test_unknown_kind(self):
        self.assertIn("unknown kind 'inkwel' (did you mean inkwell?)", errors("inkwel" + CAM))

    def test_unknown_key(self):
        self.assertIn("cam has no 'lense' (did you mean lens?)", errors("cam lense=50"))

    def test_bad_value(self):
        self.assertIn("lens=4o: expected a number", errors("cam lens=4o"))

    def test_bad_enum(self):
        self.assertIn("one of", errors("render look=agx-mch" + CAM))
        self.assertIn("did you mean agx-mhc", errors("render look=agx-mch" + CAM))

    def test_missing_object_and_anchor(self):
        self.assertIn("no object 'inkwel' (did you mean inkwell?)", errors("inkwell\nquill at=inkwel.mouth" + CAM))
        self.assertIn("has no anchor 'mout' (did you mean mouth?)", errors("inkwell\nquill at=inkwell.mout" + CAM))

    def test_reference_must_come_first(self):
        self.assertIn("put 'b1' above this line", errors("book b2 on=b1\nbook b1" + CAM))

    def test_unknown_material(self):
        self.assertIn("no material 'calfskin'", errors("book mat=calfskin" + CAM))

    def test_duplicate_name(self):
        self.assertIn("already line 1", errors("book b\nbook b" + CAM))

    def test_no_camera(self):
        self.assertIn("no camera", errors("book"))

    def test_every_error_at_once(self):
        self.assertEqual(len(errors("inkwel\ncam lense=50 lens=4o").splitlines()), 3)


class Patch(unittest.TestCase):
    def test_set_nudge_and_clear(self):
        out, notes = lang.patch(SCENE, ["stick.watts=9", "cam.lens+=8", "page.rot-=3", "inkwell.at-=0.03,0", "book3.rough=-"])
        lines = {l.name: l for l in lang.load(out)}
        self.assertEqual(lines["stick"].v["watts"], 9.0)
        self.assertEqual(lines["cam"].v["lens"], 50.0)
        self.assertEqual(lines["page"].v["rot"], [0.0, 0.0, -12.0])
        self.assertEqual(lines["inkwell"].v["at"], [0.16, 0.02])
        self.assertNotIn("rough", lines["book3"].raw)
        self.assertIn("cam.lens 42 -> 50", notes)

    def test_patch_keeps_comments_and_other_lines(self):
        out, _ = lang.patch(SCENE, ["rim.watts=5"])
        self.assertIn("# the window's cold rim", out)
        self.assertEqual(len(out.splitlines()), len(SCENE.splitlines()))
        self.assertEqual([a for a, b in zip(out.splitlines(), SCENE.splitlines()) if a != b][0].split()[:2], ["light", "rim"])

    def test_bad_patches_say_why(self):
        with self.assertRaises(TessError) as e:
            lang.patch(SCENE, ["stik.watts=9", "stick.wats=9", "cam.lens=fifty"])
        msg = str(e.exception)
        self.assertIn("did you mean stick", msg)
        self.assertIn("did you mean watts", msg)
        self.assertIn("expected a number", msg)

    def test_a_patch_that_breaks_a_reference_is_refused(self):
        with self.assertRaises(TessError):
            lang.patch(SCENE, ["quill.at=inkwell.lid"])


class Materials(unittest.TestCase):
    def test_a_mat_line_keeps_what_it_does_not_change(self):
        from tess import mats
        line = {l.name: l for l in lang.load(SCENE)}["oak2"].v
        spec = mats.resolve(mats.derive(line["from"], {k: v for k, v in line.items() if k != "from"}))
        self.assertEqual(spec["rough"], 0.42)                 # the library's oak, not the Principled default
        self.assertEqual(spec["fn"], "oak")
        self.assertEqual(spec["space"], "world")

    def test_library_defaults_to_object_space(self):
        from tess import mats
        self.assertEqual(mats.resolve(mats.LIB["feather"])["space"], "object")


class Colour(unittest.TestCase):
    def test_kelvin(self):
        warm, day = color.kelvin(1850), color.kelvin(6500)
        self.assertEqual(warm[0], 1.0)
        self.assertTrue(warm[0] > warm[1] > warm[2])
        self.assertTrue(min(day) > 0.85)                      # 6500 K is close to white


class Info(unittest.TestCase):
    def test_info_lists_every_kit(self):
        text = lang.info()
        for k in ("page", "quill", "chamberstick", "book", "window"):
            self.assertIn(f"  {k} ", text)
        self.assertIn("anchors: base,bottom,center,neck,tip,top", lang.info("quill"))


if __name__ == "__main__":
    unittest.main()


class Three(unittest.TestCase):
    """The three.js side's bookkeeping, without Blender or a browser."""

    def cli(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("tess_cli", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tess.py"))
        m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
        return m

    def test_export_cache_ignores_camera_and_render_but_not_the_set(self):
        t = self.cli()
        h = t.scene_hash(lang.load(SCENE), False)
        moved = SCENE.replace("cam at=-0.1,-0.98,0.4", "cam at=-0.2,-0.9,0.45").replace("samples=96", "samples=8")
        self.assertEqual(t.scene_hash(lang.load(moved), False), h)               # a new view needs no new GLB
        self.assertNotEqual(t.scene_hash(lang.load(SCENE.replace("rot=-9", "rot=-12")), False), h)
        self.assertNotEqual(t.scene_hash(lang.load(SCENE), True), h)             # baked is its own export

    def test_engine_flags_fail_early_and_short(self):
        t = self.cli()
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scenes", "first-sight-a.tess")
        for args, want in ((["--engine", "thre"], "did you mean three"), (["--baked"], "--baked is for --engine three"),
                           (["--engine", "three", "--baked", "--pass", "room"], "a pass needs live light")):
            with self.assertRaises(TessError) as e:
                t.main(["render", path] + args)
            self.assertIn(want, str(e.exception))


class Keys(unittest.TestCase):
    """Animation: key lines, their in-betweens and the frames a film covers."""

    def test_in_betweens(self):
        from tess import anim
        tr = [(1, 0.0), (11, 10.0)]
        self.assertEqual(anim.sample(tr, -5), 0.0)                              # holds before the first key
        self.assertEqual(anim.sample(tr, 50), 10.0)                             # and after the last
        self.assertAlmostEqual(anim.sample(tr, 6, "linear"), 5.0)
        self.assertAlmostEqual(anim.sample(tr, 6, "inout"), 5.0)                # eased, but halfway is halfway
        self.assertLess(anim.sample(tr, 3, "inout"), anim.sample(tr, 3, "linear"))
        self.assertEqual(anim.sample(tr, 10.9, "step"), 0.0)
        self.assertEqual(anim.sample([(1, [0, 0, 0]), (3, [2, 4, 6])], 2, "linear"), [1, 2, 3])
        sm = [(1, 0.0), (2, 1.0), (3, 0.0)]
        self.assertAlmostEqual(anim.sample(sm, 2, "smooth"), 1.0)               # smooth passes through every key
        self.assertEqual(anim.span([{"v": {"keys": [[5, 0], [40, 1]]}}, {"v": {"keys": [[1, 2]]}}]), (1, 40))

    def test_key_lines_read_as_their_target(self):
        lines = lang.load(SCENE + "\nkey cam.at 1=-0.1,-0.98,0.4 96=0,-0.7,0.3\nkey cam.focus 1=quill.neck 60=page.center"
                                  "\nkey stick.watts 1=7 9=6 ease=smooth")
        by = {l.name: l for l in lines}
        self.assertEqual(by["cam.at"].v["keys"], [[1, [-0.1, -0.98, 0.4]], [96, [0.0, -0.7, 0.3]]])
        self.assertEqual(by["cam.at"].v["ease"], "inout")
        self.assertEqual(by["cam.focus"].v["keys"][1][1], {"ref": "page", "anchor": "center"})
        self.assertEqual(by["stick.watts"].v["ease"], "smooth")

    def test_key_errors_say_what_would_work(self):
        for line, want in (("key cam.att 1=0,0,0", "did you mean at"), ("key lamp.at 1=0,0", "no 'lamp'"), ("key candle.at 1=0,0", "keyable: nothing"),
                           ("key stick.candle 1=0.2 9=0.1", "can't be keyed"), ("key cam.lens 1=35 1=50", "keyed twice"),
                           ("key cam.lens a=35", "not a frame"), ("key cam.lens", "no keys"),
                           ("key cam.focus 1=quill.nib 9=1", "has no anchor 'nib'"), ("key cam.lens 1=35 9=wide", "expected"),
                           ("key cam.at 1=0,0,0 9=page.center", "same sort"), ("key cam.lens 1=35 ease=bouncy", "ease=bouncy")):
            self.assertIn(want, errors(SCENE + "\n" + line), line)
        self.assertIn("put all its keys on one line", errors(SCENE + "\nkey cam.lens 1=35\nkey cam.lens 9=50"))

    def test_frames_and_the_cache(self):
        t = Three().cli()
        lines = lang.load(SCENE + "\nkey cam.lens 10=35 50=50")
        self.assertEqual(t.frame_list(None, None, lines), list(range(10, 51)))
        self.assertEqual(t.frame_list("1-10", "4", lines), [1, 5, 9, 10])        # always ends on the last frame
        self.assertEqual(t.scene_hash(lines, False), t.scene_hash(lang.load(SCENE), False))   # keys move, the GLB stays
        self.assertNotEqual(t.scene_hash(lines, True), t.scene_hash(lang.load(SCENE), True))  # but light maps hold one frame
        with self.assertRaises(TessError): t.frame_list(None, None, lang.load(SCENE))
