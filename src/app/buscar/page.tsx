import type { Metadata } from "next";
import { buscarProductos, type FiltrosProductos } from "@/lib/productos";
import { ProductGrid } from "@/components/product/ProductGrid";
import { Pagination } from "@/components/product/Pagination";
import { SearchBar } from "@/components/layout/SearchBar";
import { IconSearch } from "@/components/ui/Icons";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getConfiguracion } from "@/lib/config.server";
import { whatsappLink } from "@/lib/config";

export const metadata: Metadata = { title: "Buscar" };

export default async function BuscarPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const q = searchParams.q ?? "";
  const filtros: FiltrosProductos = {
    q,
    pagina: searchParams.pagina ? Number(searchParams.pagina) : 1,
  };
  const { productos, total, pagina, porPagina, aproximado } = q
    ? await buscarProductos(filtros)
    : { productos: [], total: 0, pagina: 1, porPagina: 24, aproximado: false };

  // Sin resultados: ofrecemos categorías y consulta por WhatsApp.
  let categorias: { slug: string; nombre: string }[] = [];
  let consultaUrl = "";
  if (q && total === 0) {
    const supabase = createClient();
    const { data } = await supabase.from("categorias").select("slug, nombre").eq("activo", true).order("nombre");
    categorias = data ?? [];
    const config = await getConfiguracion();
    consultaUrl = whatsappLink(config, `Hola Moto Plus Talar, busqué "${q}" en la web y no lo encontré. ¿Lo tienen?`);
  }

  if (!q) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center md:px-6">
        <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-brand-orange/10 text-brand-orange">
          <IconSearch className="h-8 w-8" />
        </span>
        <h1 className="mb-2 text-2xl font-bold text-base-white">¿Qué estás buscando?</h1>
        <p className="mb-6 text-sm text-base-muted">
          Buscá por nombre, código, marca o categoría.
        </p>
        <SearchBar className="w-full" autoFocus />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 md:px-6">
      <div className="mb-6">
        <SearchBar className="mb-5 max-w-xl" defaultValue={q} />
        <h1 className="text-xl font-bold text-base-white">
          Resultados para &ldquo;{q}&rdquo;
        </h1>
        <p className="text-sm text-base-muted">{total} productos encontrados</p>
        {aproximado && total > 0 && (
          <p className="mt-3 rounded-xl border border-brand-orange/30 bg-brand-orange/10 px-4 py-3 text-sm text-base-white">
            No encontramos coincidencias exactas para &ldquo;{q}&rdquo;. Te mostramos resultados parecidos.
          </p>
        )}
      </div>
      {total === 0 ? (
        <div className="mx-auto max-w-xl rounded-2xl border border-base-border bg-base-dark p-6 text-center">
          <h2 className="mb-2 text-lg font-bold text-base-white">No encontramos &ldquo;{q}&rdquo;</h2>
          <ul className="mb-5 space-y-1 text-sm text-base-muted">
            <li>Probá con menos palabras (por ejemplo &ldquo;aceite&rdquo; en vez de &ldquo;aceite sintético 10w40&rdquo;).</li>
            <li>Buscá por marca o por código del producto.</li>
            <li>Revisá la ortografía o usá otro nombre (foco, lámpara, bombita).</li>
          </ul>
          {categorias.length > 0 && (
            <div className="mb-5 flex flex-wrap justify-center gap-2">
              {categorias.map((c) => (
                <Link
                  key={c.slug}
                  href={`/categoria/${c.slug}`}
                  className="rounded-full border border-base-border bg-base-surface px-3 py-1.5 text-sm text-base-white hover:border-brand-orange hover:text-brand-orange"
                >
                  {c.nombre}
                </Link>
              ))}
            </div>
          )}
          {consultaUrl && (
            <a
              href={consultaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block rounded-xl bg-brand-orange px-5 py-3 text-sm font-semibold text-white hover:opacity-90"
            >
              Consultanos por WhatsApp
            </a>
          )}
        </div>
      ) : (
        <ProductGrid productos={productos} />
      )}
      <Pagination
        pagina={pagina}
        total={total}
        porPagina={porPagina}
        basePath="/buscar"
        searchParams={searchParams}
      />
    </div>
  );
}
