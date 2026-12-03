"""Original ISyMarket editorial directions; deterministic contribution manifests."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
# title, descriptor, background, surface, ink, accent, muted, border, display, columns, radius, composition, eyebrow, headline, catalog, story
D = [
("Asfalto / 01","Streetwear brutalista: manifiesto, escaparate angular y catálogo compacto","#111214","#1D2022","#F4F4EE","#B9F34B","#B8BDB6","#393F39","Arial Black, Impact, sans-serif",3,0,"feature","DROP / COLECCIÓN","La calle marca el ritmo","Explora el drop","Diseño sin uniforme"),
("Miga & Tiempo","Panadería editorial: portada de revista, relato de oficio y escaparate de horno","#F6ECD9","#FFFAF0","#43271C","#A34A24","#735748","#DBC8AE","Georgia, serif",3,2,"story","EL OFICIO DEL PAN","Hecho despacio","Del horno a tu mesa","La paciencia tiene sabor"),
("Bruma / Café","Café de especialidad: menú editorial, pausa visual y ritual de origen","#F1EBDE","#E5DCCB","#362A21","#49613A","#65594E","#C8B9A2","Georgia, serif",2,8,"menu","CAFÉ DE ESPECIALIDAD","Una pausa bien hecha","La carta","El ritual del café"),
("La Esquina","Abarrotes: señalética de mercado, catálogo primero y fichas de compra rápidas","#F6F6E8","#FFFFFF","#183B27","#22723F","#51634D","#D9E3CD","Arial, sans-serif",4,12,"catalog","TU TIENDA DE TODOS LOS DÍAS","Todo a la mano","Compra por producto","Cerca de ti"),
("Áurea","Joyería de autor: vitrina asimétrica, grandes márgenes y detalle de pieza","#F9F7F1","#F0EBE1","#332B23","#725326","#71675C","#D7CDBC","Georgia, serif",2,0,"feature","PIEZAS DE AUTOR","Objetos para recordar","La colección","El valor del detalle"),
("Fuego & Mesa","Restaurante: cartel gastronómico, menú en filas y contraste cálido","#201513","#32201B","#FFF0D9","#B43B25","#D6BCAF","#644036","Impact, Arial Black, sans-serif",2,4,"menu","A LA MESA","El sabor manda","La carta","Una mesa, muchas historias"),
("Circuito","Electrónica: consola técnica, escaparate de especificaciones y cuadrícula modular","#101923","#182634","#E8F2FF","#2765C7","#A8BED1","#30475A","system-ui, sans-serif",3,6,"catalog","TECNOLOGÍA / EQUIPO","Conecta con lo que sigue","Equipo disponible","Encuentra tu configuración"),
("Edición / 08","Moda: revista de colección, ritmo de página y escaparate en dos columnas","#F9F8F5","#E8E4DE","#211E1C","#57433A","#67615C","#D0CAC3","Georgia, serif",2,0,"story","COLECCIÓN / ESTUDIO","Vestir es una forma de mirar","La edición","Una mirada propia"),
("Herbario","Florería: composición botánica, galería suave y secciones orgánicas","#F1F3E9","#E0E8D6","#294333","#4B704E","#5D6F59","#CAD5BD","Georgia, serif",3,28,"gallery","BOTÁNICA / TEMPORADA","Regala un instante","Flores y arreglos","La naturaleza a tu ritmo"),
("Materia","Cosmética: laboratorio sensorial, bodegón escultórico y ritual de cuidado","#F5E8E2","#EAD4C9","#412F36","#844C5C","#725A61","#DEC0B9","Georgia, serif",3,24,"feature","RITUALES DE CUIDADO","Tu espacio, tu ritmo","El ritual","Cuida con intención"),
("Margen","Librería: índice editorial, estantes en filas y recomendación destacada","#F7F1E3","#FFFCF3","#282B3B","#394975","#666B76","#D7CCB7","Georgia, serif",2,0,"index","LEER / DESCUBRIR","Siempre hay otra historia","El estante","Entre páginas"),
("Punto & Línea","Papelería: composición gráfica, módulos de color y catálogo creativo","#F6F4FF","#FFFFFF","#30204A","#6144B1","#6B5B83","#DAD1EA","Arial Black, Arial, sans-serif",3,14,"gallery","IDEAS EN PAPEL","Haz espacio para crear","Materiales","Todo empieza con una línea"),
("Manada","Mascotas: gráfica expresiva, módulos redondeados y compra por necesidades","#FFF2D9","#FFFFFF","#3D2B28","#A84727","#745B4B","#E7D3AF","Trebuchet MS, Arial, sans-serif",3,32,"catalog","PARA TUS COMPAÑEROS","Más aventuras juntos","Para tu mascota","La familia crece"),
("Taller 14","Ferretería: señalética industrial, inventario denso y especificaciones claras","#F1F1EA","#FFFFFF","#252622","#735110","#5A5B54","#CDCEC2","Arial Black, Arial, sans-serif",4,0,"index","HERRAMIENTAS / SUMINISTROS","Hazlo bien. Hazlo durar.","Inventario","Para el trabajo de cada día"),
("Habitar","Muebles: arquitectura, escala, galería horizontal y materiales","#F0EBE3","#DDD4C7","#302B25","#66523F","#6B6258","#CBC0B0","Georgia, serif",2,2,"gallery","ESPACIOS / OBJETOS","La calma también se diseña","Objetos para habitar","Un lugar propio"),
("Raíz","Artesanías: geometría textil, relato de oficio y colección de piezas","#F7E6CE","#FFF3DE","#502D25","#973E28","#76594B","#DDBDA0","Georgia, serif",3,4,"story","MANOS / MATERIA","Cada pieza cuenta","Piezas y oficios","El trabajo de las manos"),
("Azúcar de Nube","Repostería: cartel lúdico, composición suave y galería de ocasiones","#FFF0F3","#FFFFFF","#652D47","#A53763","#805B6D","#EFC9D7","Trebuchet MS, Arial, sans-serif",3,32,"gallery","DULCES MOMENTOS","Celebra lo pequeño","La vitrina","Para compartir"),
("Cota","Outdoor: cartel cinético, contraste mineral y selección por equipo","#142522","#223A32","#F0F4DE","#C4E56A","#B3C4AC","#3A5848","Arial Black, Impact, sans-serif",3,2,"feature","FUERA DE RUTA","La próxima salida empieza aquí","Equipo de ruta","Sal a descubrir"),
("Pausa","Bienestar: ritmo sereno, espacio negativo y navegación por rituales","#EDF2ED","#FFFFFF","#304940","#4D705D","#5E7067","#D0DDD3","Georgia, serif",2,24,"story","BIENESTAR / EQUILIBRIO","Vuelve a tu centro","Elige tu ritual","Tiempo para ti"),
("Territorio","Mercado local: cartel de productores, mosaico de temporada y catálogo accesible","#FFF0D6","#FFF9EA","#3E3927","#81521D","#70644C","#E1C99B","Trebuchet MS, Arial, sans-serif",4,8,"catalog","PRODUCTORES / MERCADO","Lo bueno está cerca","La cosecha del mercado","Compra con cercanía"),
]
def node(id,t,props=None,layout=None,style=None,children=None,mobile=None):
    n={"id":id,"type":t,"props":props or {}}
    if layout:n["layout"]=layout
    if style:n["style"]=style
    if children:n["children"]=children
    if mobile:n["responsive"]={"mobile":mobile}
    return n
def main():
    slots=json.loads((ROOT/"templates/slots.json").read_text())["slots"]
    for slot,d in zip(slots,D,strict=True):
        title,desc,bg,surface,ink,accent,muted,border,font,cols,radius,layout,eyebrow,headline,catalog,story=d
        id=slot["id"]; sector=slot["sector"]; n=slot["slot"]
        tokens={"color-bg":bg,"color-surface":surface,"color-primary":ink,"color-accent":accent,"color-text":ink,"color-muted":muted,"color-border":border,"font-display":font,"font-body":"system-ui, sans-serif","radius-card":f"{radius}px"}
        bp={"desktop":{"container_max":"1320px" if layout in ("catalog","gallery") else "1160px","columns":cols,"padding":"32px"},"mobile":{"container_max":"100%","columns":1 if layout in ("menu","index") else 2,"padding":"16px"}}
        header=node("header_main","header",{"brand":title,"cta_label":"Hacer pedido"},{"display":"flex","align":"center","justify":"between"})
        hero=node("hero_main","hero",{"eyebrow":eyebrow,"title":title,"tagline":"","cta_label":"Hacer pedido","cta2_label":"Ver catálogo","role":"hero"},children=[node("hero_motto","text",{"heading":headline})])
        grid=node("catalog_grid","product_grid",{"heading":catalog,"subheading":"Explora el catálogo y elige tu pedido."})
        storynode=node("story_section","text",{"heading":story,"body":""})
        feature=node("feature_main","product_feature",{})
        contact=node("contact_section","contact",{"heading":"Contacto"})
        faq=node("faq_main","faq",{"heading":"Antes de pedir"})
        footer=node("footer_main","footer",{"line":title})
        if layout=="feature": children=[header,hero,feature,grid,storynode,contact,faq,footer]
        elif layout=="story": children=[header,hero,node("editorial_pair","section",{},{"display":"grid","columns":2,"gap":"24px"},children=[storynode,feature],mobile={"layout":{"columns":1}}),grid,faq,contact,footer]
        elif layout=="menu": children=[header,hero,node("menu_intro","section",{},children=[storynode]),grid,contact,faq,footer]
        elif layout=="catalog": children=[header,hero,grid,node("catalog_aside","section",{},{"display":"grid","columns":2,"gap":"24px"},children=[storynode,contact],mobile={"layout":{"columns":1}}),faq,footer]
        elif layout=="gallery": children=[header,hero,grid,feature,storynode,faq,contact,footer]
        else: children=[header,hero,grid,storynode,feature,contact,faq,footer]
        doc={"schema":"isymarket.document/v1","template_id":id,"template_revision":"1.0.0","tokens":tokens,"breakpoints":bp,"root":node("page_root","page",{"title":title},{"display":"stack","gap":"36px"},children=children)}
        base=f"templates/contributions/{id}"
        manifest={"schema":"isymarket.template/v1","id":id,"revision":"1.0.0","status":"PUBLISHED","title":title,"description":desc,"sector":sector,"aesthetic_tags":[layout,sector,"original"],"layout_kind":f"{layout}_{n:02}","capabilities":["product_grid","variants","shipping_rules","custom_palette","scroll_animations"],"slots":["header","hero","product_grid","text","faq","contact","footer"],"tokens":tokens,"breakpoints":bp,"assets":[{"slot":"hero_image","role":"hero","required":False,"fallback":"decorative_css","license":"ORIGINAL_CODE","provenance":"ChatGPT original abstract decoration; not merchant photography"},{"slot":"brand_logo","role":"logo","required":False,"fallback":"monogram","license":"MERCHANT_OR_GENERATED","provenance":"merchant upload"},{"slot":"product_images","role":"product","required":False,"fallback":"named_placeholder","license":"MERCHANT_OR_GENERATED","provenance":"merchant upload; preview drawings are illustrative only"}],"requirements":{"min_products":0,"supports_variants":True,"supports_shipping":True},"compatibility":{"document_schema":"isymarket.document/v1","min_engine":"1.0.0"},"preview_refs":{"desktop":f"{base}/preview_desktop.png","mobile":f"{base}/preview_mobile.png"},"fallbacks":{"missing_product_image":"named_placeholder","missing_logo":"brand_monogram"},"document":doc}
        out=ROOT/base/"template.json";out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n")
if __name__=="__main__":main()
