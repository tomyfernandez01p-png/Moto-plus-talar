import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { rankingBusqueda } from "@/lib/productos";

export const dynamic = "force-dynamic";

const sinTildes = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Sugerencias mientras el cliente escribe: hasta 6 productos y las categorías que coinciden. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ productos: [], categorias: [], aproximado: false });

  const supabase = createClient();
  const { ids, aproximado } = await rankingBusqueda(q, 6);
  const top = ids.slice(0, 6);

  const [{ data: productos }, { data: categorias }] = await Promise.all([
    top.length
      ? supabase
          .from("vista_productos")
          .select("id, slug, nombre, precio_vigente, imagen_principal_url, marca_nombre")
          .eq("activo", true)
          .in("id", top)
      : Promise.resolve({ data: [] as never[] }),
    supabase.from("categorias").select("slug, nombre").eq("activo", true),
  ]);

  const orden = new Map(top.map((id, i) => [id, i]));
  const lista = [...(productos ?? [])].sort((a, b) => (orden.get(a.id) ?? 0) - (orden.get(b.id) ?? 0));

  const qn = sinTildes(q);
  const cats = (categorias ?? [])
    .filter((c) => {
      const n = sinTildes(c.nombre);
      return qn.split(/\s+/).some((p) => p.length >= 3 && (n.includes(p) || p.includes(n.slice(0, Math.max(4, n.length - 1)))));
    })
    .slice(0, 3);

  return NextResponse.json({ productos: lista, categorias: cats, aproximado });
}
