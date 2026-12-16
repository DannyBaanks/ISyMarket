"""Blender 5.3 · ejecutar con --background --factory-startup --python modelar.py.
Los modelos se exportan con eje vertical Y en glTF. El vinilo se centra en el eje del plato.
"""
import random
import sys
from math import cos, sin, pi, tau, sqrt
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
WEB = HERE.parents[1] / 'src/web/modelos'
rng = random.Random(915)
if not bpy.app.background or bpy.data.filepath or "--factory-startup" not in sys.argv:
    raise RuntimeError("Usa Blender con --background --factory-startup y sin abrir un proyecto.")
scene = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.object.select_all(action='DESELECT')
for ob in list(scene.objects):
    scene.collection.children[0].objects.unlink(ob)


def rgb(hexcode):
    return Vector([((v / 255 + .055) / 1.055) ** 2.4 if v > 10 else v / 3294.6
                   for v in bytes.fromhex(hexcode)])


def finish(name, roughness, metal=0):
    mat = bpy.data.materials.new(name)
    tree = mat.node_tree
    bsdf = tree.nodes.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = roughness
    colour = tree.nodes.new('ShaderNodeVertexColor')
    colour.layer_name = 'Color'
    colour.location = (-500, 300)
    tree.links.new(colour.outputs[0], bsdf.inputs['Base Color'])
    return mat


class Surface:
    """Join small details with the same finish into a single draw call."""
    def __init__(self, name, roughness=.52, metal=0):
        self.mat = finish(name, roughness, metal)
        self.points, self.faces, self.colors = [], [], []

    def grid(self, m, n, sample, loop=True, reverse=False):
        start = len(self.points)
        stride = n if loop else n + 1
        for j in range(m+1):
            for i in range(stride):
                pos, col = sample(i/n, j/m)
                self.points.append(pos)
                self.colors.append((rgb(col) if isinstance(col, str) else col).to_4d())
                if j:
                    if not loop and i == n:
                        continue
                    k = start + j*stride
                    a, b = k+i, k+(i+1)%stride
                    face = (a-stride, b-stride, b, a)
                    self.faces.append(face[::-1] if reverse else face)

    def lathe(self, profile, n=48, shade=None):
        def point(u, v):
            r, z, c = profile[round(v*(len(profile)-1))]
            a = tau*u
            return ((r*cos(a), r*sin(a), z), shade(a,r,z,c) if shade else c)
        self.grid(len(profile)-1, n, point)

    def tube(self, centers, widths, colors, axis=(0,1,0), n=10):
        pts = list(map(Vector, centers))
        def point(u,v):
            j = round(v*(len(pts)-1))
            tangent = (pts[min(len(pts)-1,j+1)]-pts[max(0,j-1)]).normalized()
            x = tangent.cross(Vector(axis)).normalized()
            y = tangent.cross(x)
            return pts[j] + widths[j]*(x*cos(tau*u)+y*sin(tau*u)), colors[j]
        self.grid(len(pts)-1,n,point)

    def emit(self, collection):
        mesh = bpy.data.meshes.new(self.mat.name)
        mesh.from_pydata(self.points, [], self.faces)
        mesh.shade_smooth()
        colors = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
        for attr,col in zip(colors.data,self.colors):
            attr.color = col
        mesh.materials.append(self.mat)
        ob = bpy.data.objects.new(mesh.name,mesh)
        collection.objects.link(ob)
        return ob


def concha(collection):
    dough = Surface('Brioche tostado', .8)
    def bake(a,r,z,c):
        return rgb(c) * (1+.08*sin(5*a+z*6)+rng.uniform(-.075,.075))
    dough.lathe([(.002,.008,'ad4c16'),(.63,.008,'ad4c16'),(.8,.04,'dc7823'),
                 (.935,.115,'ffbd55'),(.99,.22,'ffbf61'),(1,.305,'f9a03e'),
                 (.985,.391,'e78327'),(.946,.477,'cc5513'),(.86,.58,'cc5918'),
                 (.73,.69,'d76c21'),(.55,.78,'e88528'),(.35,.84,'f09129'),
                 (.16,.875,'e98022'),(.002,.88,'e98022')],64,bake)
    dough.emit(collection)
    crust = Surface('Azúcar de fresa', .86)
    # Arcs sweep across the dome, growing closer together near the hinge.
    # The radial map preserves the silhouette at the edge of the bun.
    def cap(x,y,h):
        r = sqrt(x*x+y*y)
        f = 1.40
        k = sin(f*r)/max(r,.0001)
        z = .304 + .583*cos(f*r)
        return (x*(k+h*1.15), y*(k+h*1.15), z+h*(1-.48*r*r))
    bounds = [-1,-.76,-.49,-.2,.10,.40,.67,.88,1]
    for band,(left,right) in enumerate(zip(bounds,bounds[1:])):
        def point(u,v):
            t = .5-.5*cos(pi*v)
            x = left+(right-left)*t + .016*(1-2*t)
            y = (2*u-1)*sqrt(1-x*x)
            angle = -.32+1.05*y+.06*y*y
            a,b = x*cos(angle)-y*sin(angle), x*sin(angle)+y*cos(angle)
            edge = min(1.,min(u,1-u)*32)
            profile = (sin(pi*v)*edge)**.63
            h = -.04 + .117*profile**.6 + rng.uniform(-.014,.014)
            base = rgb('fc658a').lerp(rgb('ffbac4'),.13+.47*profile)
            return cap(a,b,h),base*(.54+.46*profile+rng.uniform(-.11,.11))
        crust.grid(10,36,point,False,True)
        for _ in range(27):
            pos,_ = point(rng.uniform(.12,.88),rng.uniform(.22,.78))
            center = Vector(pos)
            normal = Vector((pos[0],pos[1],(pos[2]-.3)*2.7)).normalized()
            x = normal.cross(Vector((0,1,0))).normalized()
            y = normal.cross(x)
            center += normal*.008
            size = rng.uniform(.006,.015)
            crust.grid(1,4,lambda u,v: (center + size*((1-v)*(x*cos(tau*u)+y*sin(tau*u))
                                                   + (v-.4)*normal),'ffe8db'))
    crust.emit(collection)


def cafe(collection):
    glaze = Surface('Barro vidriado', .25)
    brown, rim, cream, green = 'ad421c','552018','ffdf95','008b85'
    profile = [(.002,0,rim),(.43,0,rim),(.47,.025,rim),(.48,.07,rim),
               (.48,.10,brown),(.52,.128,'cb5323'),(.582,.20,'b84117'),
               (.621,.268,'aa3313'),(.635,.307,cream),(.642,.343,cream),
               (.648,.377,brown),(.657,.46,'bd4718'),(.66,.56,'c54f1f'),
               (.656,.66,'c54f20'),(.642,.746,'af3714'),(.631,.78,brown),
               (.619,.802,cream),(.606,.832,cream),(.592,.863,green),
               (.571,.912,green),(.556,.952,green),(.555,.99,cream),
               (.56,1.012,cream),(.579,1.047,rim),(.609,1.074,rim),
               (.62,1.101,'762817'),(.611,1.124,'8a3317'),(.59,1.138,rim),
               (.563,1.137,rim),(.54,1.123,'662013'),(.53,1.091,rim),
               (.5,1.025,rim),(.493,.961,rim),(.5,.89,rim),(.55,.76,rim),
               (.57,.56,rim),(.52,.29,rim),(.4,.14,rim),(.002,.14,rim)]
    glaze.lathe(profile)
    handle = [(.53,0,.88),(.626,0,.915),(.738,0,.96),(.85,0,.965),
              (.944,0,.915),(1,0,.81),(1.005,0,.69),(.96,0,.565),
              (.87,0,.448),(.756,0,.368),(.61,0,.328)]
    glaze.tube(handle,[.105,.093,.082,.082,.086,.089,.09,.085,.081,.085,.11],
               ['8a2b12']+['b74417']*9+['8a2b12'],n=14)
    glaze.emit(collection)
    paint = Surface('Pincel de engobe', .32)
    def petal(angle,z,w,h,rot,color):
        def point(u,v):
            x,y = w*v*cos(tau*u), h*v*sin(tau*u)
            height = z + y*cos(rot)+x*sin(rot)
            a = angle+(x*cos(rot)-y*sin(rot))/.655
            r = .66-.36*(height-.555)**2+.006+.004*(1-v)
            return (r*cos(a),r*sin(a),height),color
        paint.grid(1,10,point,reverse=True)
    for i in range(7):
        a = -pi/2+i*tau/7
        for j in range(8):
            rot = j*pi/4+.16
            petal(a-.151*sin(rot),.555+.1*cos(rot),.029,.071,rot,'fff0bb')
        petal(a,.555,.046,.046,0,'ffb218')
        for j in (-1,1):
            petal(a+pi/7,.555+j*.06,.041,.075,j*.75,'59d9b1')
            petal(a+pi/7+j*.1,.555,.019,.019,0,'ffdc8c')
    paint.emit(collection)
    liquid = Surface('Café de olla',.14)
    liquid.lathe([(.51,1.025,'5c2008'),(.487,1.014,'8e370c'),(.454,1.008,'502008'),
                  (.4,1.007,'351007'),(.002,1.007,'260b07')])
    for j in range(35):
        a = rng.uniform(0,tau)
        r = rng.uniform(.406,.473)
        s = rng.uniform(.007,.024)
        liquid.grid(2,7,lambda u,v:((r*cos(a)+s*cos(tau*u)*cos(v*1.5),
                                     r*sin(a)+s*sin(tau*u)*cos(v*1.5),
                                     1.012+s*.64*sin(v*1.5)), 'c06a27' if v==0 else '78320d'))
    liquid.emit(collection)
    stick = Surface('Canela enrollada', .72)
    for i in range(2):
        def scroll(u,v):
            a = u*tau*1.7
            r = .067-.051*u
            h = v*(.64+.008*sin(a*4))-.2
            x = cos(a)*r + (i-.5)*.086
            y = sin(a)*r
            return (-.31+x*.903-h*.43,.17+y,1.03+x*.43+h*.903), rgb('c46626')*(1-.75*u+.1*sin(8*a))
        stick.grid(1,39,scroll,False)
    stick.emit(collection)


def vinilo(collection):
    vinyl = Surface('Vinilo prensado',.36,.32)
    dark = '14131f'
    profile=[(.028,-.016,dark),(.95,-.016,dark),(.986,-.022,dark),
             (.998,-.018,'434154'),(1,0,dark),(.997,.018,'635f74'),(.983,.021,dark),
             (.968,.016,dark)]
    for i in range(29):
        r = .952-i*.019
        profile.append((r,.016,'10101b' if i%7==0 else ('484559' if i%2 else '191826')))
    profile += [(.399,.016,'0e0c16'),(.37,.017,'2f2d40'),(.355,.018,'0e0c16'),
                (.028,.018,dark),(.028,-.016,dark)]
    def groove(a,r,z,c):
        flare = abs(cos(a-.67))**14
        return rgb(c)+rgb('777995')*(flare*(.48 if z<.016 else 1))
    vinyl.lathe(profile,80,groove)
    vinyl.emit(collection)
    art = Surface('Lado A · Amanecer',.58)
    for side in [1,-1]:
        art.lathe([(.354,.019*side,'fcbe36'),(.331,.019*side,'fcbe36'),
                   (.323,.019*side,'9b251d'),(.317,.019*side,'ff6841'),
                   (.041,.019*side,'ff6038'),(.028,.019*side,'ffdf8f')][::side])
        for j in range(18):
            a=tau*j/18
            def ray(u,v):
                r=.148+.14*v
                t=a+(u-.5)*(.28-.22*v)
                return (r*cos(t),r*sin(t),side*.020),'ffda66'
            art.grid(1,1,ray,False,side==1)
        art.lathe([(.154,.021*side,'ffcd42'),(.028,.021*side,'ffdf7b')][::side])
    art.emit(collection)


def build(key,fn):
    collection = bpy.data.collections.new(key)
    scene.collection.children.link(collection)
    fn(collection)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in collection.objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = collection.objects[0]
    result = bpy.ops.export_scene.gltf(filepath=str(WEB/f'{key}.glb'),export_format='GLB',
                                      use_selection=True,export_animations=False,
                                      export_vertex_color='MATERIAL',export_texcoords=False)
    assert 'FINISHED' in result
    return collection


sets = [build('concha',concha),build('cafe-de-olla',cafe),build('vinilo',vinilo)]


def arrange(collection, xyz, rotation, scale):
    root = bpy.data.objects.new(collection.name,None)
    collection.objects.link(root)
    for ob in collection.objects:
        if ob != root:
            ob.parent = root
    root.location = xyz
    root.rotation_euler = rotation
    root.scale = (scale,)*3


arrange(sets[0], (.37,-.97,0), (0,0,-.15), .98)
arrange(sets[1], (-1.03,.09,0), (0,0,2.99), 1.25)
arrange(sets[2], (.98,.65,1.22), (1.29,0,-.32), 1.26)
studio = bpy.data.collections.new('Estudio')
scene.collection.children.link(studio)


def link(obj):
    for col in list(obj.users_collection):
        col.objects.unlink(obj)
    studio.objects.link(obj)
    return obj


def pedestal(name,radius,z,color,bevel):
    bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=radius,depth=.32,location=(0,0,z-.16))
    ob = link(bpy.context.object)
    ob.name = name
    mod = ob.modifiers.new('Canto suave','BEVEL')
    mod.width = bevel
    mod.segments = 5
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb(color),1)
    mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (*rgb(color),1)
    ob.data.materials.append(mat)


pedestal('Porcelana',2.57,0,'ffdfac',.09)
pedestal('Canto carmín',2.55,-.28,'cf4324',.015)
pedestal('Mantel verde',100,-.37,'125c54',.01)
bpy.ops.object.camera_add(location=(0,-8.5,5.5))
camera = link(bpy.context.object)
camera.rotation_euler = (Vector((0,0,.82))-camera.location).to_track_quat('-Z','Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 5.84
scene.camera = camera
for pos,power,size,tint in [((-3,-4,6),580,4,'fff1dd'),((4,-1,4),280,3,'ffeacf'),
                            ((1,4,5),640,3,'fff3da')]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    lamp = link(bpy.context.object)
    lamp.data.energy, lamp.data.size, lamp.data.color = power,size,rgb(tint)
    lamp.rotation_euler = (-lamp.location).to_track_quat('-Z','Y').to_euler()
scene.world.color=(.25,.25,.25)
scene.render.engine='CYCLES'
scene.cycles.samples=16
scene.cycles.use_denoising=True
scene.cycles.max_bounces=4
scene.render.resolution_x,scene.render.resolution_y = 1440,1080
scene.render.resolution_percentage = 100
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.render.filepath='//cafe-canela.png'
bpy.ops.object.select_all(action='DESELECT')
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        area.spaces.active.region_3d.view_perspective = 'CAMERA'
        area.spaces.active.overlay.show_overlays = False
        area.spaces.active.shading.color_type = 'VERTEX'
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'cafe-canela.blend'),compress=True)
