import { createClient } from "@/lib/supabase/server";

export interface FiltrosProductos {
  categoriaSlug?: string;
  marcaSlug?: string;
  q?: string;
  destacado?: boolean;
  oferta?: boolean;
  nuevo?: boolean;
  marcaMoto?: string;
  modeloMoto?: string;
  anioMoto?: number;
  orden?: "relevancia" | "precio_asc" | "precio_desc" | "novedad";
  pagina?: number;
  porPagina?: number;
}

const PAGE_SIZE = 24;

const normalizar = (t: string | null | undefined) =>
  (t ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Búsqueda por texto tolerante (función `buscar_productos` en la base): entiende
 * palabras sueltas en cualquier orden, tildes, plurales, sinónimos (foco/lámpara,
 * goma/cubierta, etc.) y errores de tipeo. Devuelve los ids ordenados por
 * relevancia. Si hay productos que matchean TODAS las palabras se devuelven solo
 * esos; si no, los más parecidos y `aproximado` en true para avisarlo en pantalla.
 */
export async function rankingBusqueda(q: string, maximo = 60) {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("buscar_productos", { q: q.trim() });
  if (error || !data) {
    if (error) console.error("rankingBusqueda", error);
    return { ids: [] as string[], aproximado: false };
  }
  const exactos = data.filter((r) => r.coincidencias >= r.total_terminos);
  if (exactos.length > 0) {
    return { ids: exactos.slice(0, 300).map((r) => r.id), aproximado: false };
  }
  const maxCoinc = Math.max(0, ...data.map((r) => r.coincidencias));
  const parecidos = data.filter((r) => r.coincidencias === maxCoinc).slice(0, maximo);
  return { ids: parecidos.map((r) => r.id), aproximado: parecidos.length > 0 };
}

/**
 * IDs de productos con compatibilidad REAL cargada para la moto elegida.
 * Coincide por `moto_id` (catálogo `motos`) o, si la fila se cargó solo con
 * texto, por marca + modelo normalizados (sin distinguir mayúsculas ni
 * espacios dobles). Una fila sin año desde/hasta se interpreta como "el
 * admin no acotó el rango" (vale para cualquier año); si SÍ tiene rango, el
 * año elegido debe caer dentro. Nunca se asume compatibilidad que no esté
 * cargada.
 */
async function productosCompatiblesConMoto(marca: string, modelo?: string, anio?: number): Promise<string[]> {
  const supabase = createClient();
  const marcaN = normalizar(marca);
  const modeloN = normalizar(modelo);

  const { data: motos } = await supabase.from("motos").select("id, marca, modelo");
  const motoIds = (motos ?? [])
    .filter((m) => normalizar(m.marca) === marcaN && (!modeloN || normalizar(m.modelo) === modeloN))
    .map((m) => m.id);

  const { data: filas } = await supabase
    .from("producto_compatibilidad")
    .select("producto_id, moto_id, marca_moto, modelo_moto, anio_desde, anio_hasta");

  const ids = (filas ?? [])
    .filter((f) => {
      const porMoto = f.moto_id != null && motoIds.includes(f.moto_id);
      const porTexto =
        normalizar(f.marca_moto) === marcaN && (!modeloN || normalizar(f.modelo_moto) === modeloN);
      if (!porMoto && !porTexto) return false;
      if (anio) {
        if (f.anio_desde != null && anio < f.anio_desde) return false;
        if (f.anio_hasta != null && anio > f.anio_hasta) return false;
      }
      return true;
    })
    .map((f) => f.producto_id);
  return Array.from(new Set(ids));
}

export async function buscarProductos(filtros: FiltrosProductos) {
  const supabase = createClient();
  const pagina = Math.max(1, filtros.pagina ?? 1);
  const porPagina = filtros.porPagina ?? PAGE_SIZE;
  const desde = (pagina - 1) * porPagina;
  const hasta = desde + porPagina - 1;

  // La compatibilidad por moto vive en otra tabla: primero resolvemos los
  // producto_id compatibles y después filtramos vista_productos por ese set.
  let idsCompatibles: string[] | null = null;
  if (filtros.marcaMoto) {
    idsCompatibles = await productosCompatiblesConMoto(
      filtros.marcaMoto,
      filtros.modeloMoto,
      filtros.anioMoto
    );
    if (idsCompatibles.length === 0) {
      return { productos: [], total: 0, pagina, porPagina, aproximado: false };
    }
  }

  // Búsqueda por texto: primero se resuelve el ranking (tolerante a tildes, orden de
  // palabras, sinónimos y errores de tipeo) y después se aplican los demás filtros.
  const texto = filtros.q?.trim();
  if (texto) {
    const { ids, aproximado } = await rankingBusqueda(texto);
    if (ids.length === 0) {
      return { productos: [], total: 0, pagina, porPagina, aproximado: false };
    }
    let qt = supabase.from("vista_productos").select("*").eq("activo", true).in("id", ids);
    if (filtros.categoriaSlug) qt = qt.eq("categoria_slug", filtros.categoriaSlug);
    if (filtros.marcaSlug) qt = qt.eq("marca_slug", filtros.marcaSlug);
    if (filtros.destacado) qt = qt.eq("destacado", true);
    if (filtros.oferta) qt = qt.eq("en_oferta", true);
    if (filtros.nuevo) qt = qt.eq("es_nuevo", true);
    if (idsCompatibles) qt = qt.in("id", idsCompatibles);
    const { data: filas, error: errorTexto } = await qt;
    if (errorTexto) {
      console.error("buscarProductos", errorTexto);
      return { productos: [], total: 0, pagina, porPagina, aproximado: false };
    }
    const posicion = new Map(ids.map((id, i) => [id, i]));
    const lista = [...(filas ?? [])];
    switch (filtros.orden) {
      case "precio_asc":
        lista.sort((a, b) => a.precio_vigente - b.precio_vigente);
        break;
      case "precio_desc":
        lista.sort((a, b) => b.precio_vigente - a.precio_vigente);
        break;
      case "novedad":
        lista.sort((a, b) => (b.fecha_alta ?? "").localeCompare(a.fecha_alta ?? ""));
        break;
      default:
        lista.sort((a, b) => (posicion.get(a.id) ?? 0) - (posicion.get(b.id) ?? 0));
    }
    return { productos: lista.slice(desde, hasta + 1), total: lista.length, pagina, porPagina, aproximado };
  }

  let query = supabase.from("vista_productos").select("*", { count: "exact" }).eq("activo", true);

  if (filtros.categoriaSlug) query = query.eq("categoria_slug", filtros.categoriaSlug);
  if (filtros.marcaSlug) query = query.eq("marca_slug", filtros.marcaSlug);
  if (filtros.destacado) query = query.eq("destacado", true);
  if (filtros.oferta) query = query.eq("en_oferta", true);
  if (filtros.nuevo) query = query.eq("es_nuevo", true);
  if (idsCompatibles) query = query.in("id", idsCompatibles);
  // Un solo producto por grupo de variantes (color/diseño) en el catálogo. Si se busca por
  // texto o por moto se muestran las variantes que coinciden, cada una con su propio link.
  if (!filtros.q && !idsCompatibles) query = query.eq("variante_principal", true);

  switch (filtros.orden) {
    case "precio_asc":
      query = query.order("precio_vigente", { ascending: true });
      break;
    case "precio_desc":
      query = query.order("precio_vigente", { ascending: false });
      break;
    case "novedad":
      query = query.order("fecha_alta", { ascending: false });
      break;
    default:
      query = query.order("destacado", { ascending: false }).order("fecha_alta", { ascending: false });
  }

  const { data, count, error } = await query.range(desde, hasta);
  if (error) {
    console.error("buscarProductos", error);
    return { productos: [], total: 0, pagina, porPagina, aproximado: false };
  }

  return { productos: data ?? [], total: count ?? 0, pagina, porPagina, aproximado: false };
}

export async function getProductoPorSlug(slug: string) {
  const supabase = createClient();
  const { data: producto } = await supabase
    .from("vista_productos")
    .select("*")
    .eq("slug", slug)
    .eq("activo", true)
    .maybeSingle();

  if (!producto) return null;

  const [{ data: imagenes }, { data: compatibilidad }, { data: relacionados }, { data: variantes }] = await Promise.all([
    supabase
      .from("producto_imagenes")
      .select("*")
      .eq("producto_id", producto.id)
      .order("orden"),
    supabase.from("producto_compatibilidad").select("*").eq("producto_id", producto.id),
    supabase
      .from("vista_productos")
      .select("*")
      .eq("categoria_id", producto.categoria_id ?? "")
      .eq("activo", true)
      .neq("id", producto.id)
      .eq("variante_principal", true)
      .limit(6),
    producto.grupo_variante
      ? supabase
          .from("vista_productos")
          .select("id, slug, nombre, codigo, variante_etiqueta, variante_tipo, estado_stock, imagen_principal_url")
          .eq("grupo_variante", producto.grupo_variante)
          .eq("activo", true)
          .order("codigo")
      : Promise.resolve({ data: [] }),
  ]);

  // Productos cargados solo con imagen principal (sin filas en producto_imagenes):
  // se usa esa foto para que la ficha nunca quede sin imagen.
  let galeria = imagenes ?? [];
  if (galeria.length === 0 && producto.imagen_principal_url) {
    galeria = [
      { url: producto.imagen_principal_url, alt_text: producto.nombre ?? null },
    ] as unknown as typeof galeria;
  }

  return { producto, imagenes: galeria, compatibilidad: compatibilidad ?? [], relacionados: relacionados ?? [], variantes: variantes ?? [] };
}
