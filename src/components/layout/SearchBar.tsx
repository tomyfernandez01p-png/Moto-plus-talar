"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IconSearch, IconClose } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";
import { formatPrecio } from "@/lib/format";

interface Sugerencia {
  id: string;
  slug: string;
  nombre: string;
  precio_vigente: number;
  imagen_principal_url: string | null;
  marca_nombre: string | null;
}
interface Categoria {
  slug: string;
  nombre: string;
}

/** Búsquedas frecuentes: ayudan a quien no sabe cómo se llama el producto. */
const BUSQUEDAS_FRECUENTES = ["Aceite", "Casco", "Lámpara", "Batería", "Cubierta", "Kit de transmisión", "Espejo", "Intercomunicador"];

export function SearchBar({
  className,
  autoFocus,
  defaultValue = "",
}: {
  className?: string;
  autoFocus?: boolean;
  /** Precarga el valor sin leer useSearchParams acá (evita el requisito de
      Suspense boundary de Next para ese hook): quien ya conoce el query de
      la URL -- ej. /buscar -- lo pasa como prop. */
  defaultValue?: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState(defaultValue);
  const [enfocado, setEnfocado] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [productos, setProductos] = useState<Sugerencia[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [aproximado, setAproximado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);

  // Sugerencias con espera corta para no consultar en cada tecla.
  useEffect(() => {
    const texto = q.trim();
    if (texto.length < 2) {
      setProductos([]);
      setCategorias([]);
      setAproximado(false);
      setCargando(false);
      return;
    }
    setCargando(true);
    const control = new AbortController();
    const espera = setTimeout(async () => {
      try {
        const res = await fetch(`/api/buscar-sugerencias?q=${encodeURIComponent(texto)}`, {
          signal: control.signal,
        });
        if (!res.ok) throw new Error("sugerencias");
        const data = await res.json();
        setProductos(data.productos ?? []);
        setCategorias(data.categorias ?? []);
        setAproximado(Boolean(data.aproximado));
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setProductos([]);
          setCategorias([]);
        }
      } finally {
        if (!control.signal.aborted) setCargando(false);
      }
    }, 250);
    return () => {
      clearTimeout(espera);
      control.abort();
    };
  }, [q]);

  // Cierra el panel al tocar afuera.
  useEffect(() => {
    function fuera(e: MouseEvent) {
      if (contenedor.current && !contenedor.current.contains(e.target as Node)) setAbierto(false);
    }
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);

  function buscar(e: React.FormEvent) {
    e.preventDefault();
    const query = q.trim();
    if (!query) return;
    setAbierto(false);
    router.push(`/buscar?q=${encodeURIComponent(query)}`);
  }

  const texto = q.trim();
  const hayTexto = texto.length >= 2;
  const panelVisible = abierto;

  return (
    <form onSubmit={buscar} className={className}>
      <div
        ref={contenedor}
        className={cn(
          "relative w-full transition-shadow duration-200 ease-smooth",
          enfocado && "shadow-glow-sm"
        )}
      >
        <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-base-muted" />
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => {
            setEnfocado(true);
            setAbierto(true);
          }}
          onBlur={() => setEnfocado(false)}
          onKeyDown={(e) => e.key === "Escape" && setAbierto(false)}
          autoFocus={autoFocus}
          placeholder="Buscá productos, códigos o marcas…"
          aria-label="Buscar productos"
          autoComplete="off"
          className="w-full rounded-xl border border-base-border bg-base-dark py-3 pl-11 pr-10 text-sm text-base-white placeholder:text-base-muted transition-colors duration-200 focus:border-brand-orange focus:outline-none focus:ring-1 focus:ring-brand-orange"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ("")}
            aria-label="Limpiar búsqueda"
            className="focus-ring absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-base-muted hover:bg-base-surface hover:text-base-white"
          >
            <IconClose className="h-4 w-4" />
          </button>
        )}

        {panelVisible && (
          <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-2xl border border-base-border bg-base-dark p-2 shadow-card-hover">
            {!hayTexto ? (
              <div className="p-2">
                <p className="mb-2 text-xs font-semibold text-base-muted">Búsquedas frecuentes</p>
                <div className="flex flex-wrap gap-2">
                  {BUSQUEDAS_FRECUENTES.map((b) => (
                    <Link
                      key={b}
                      href={`/buscar?q=${encodeURIComponent(b)}`}
                      onClick={() => setAbierto(false)}
                      className="rounded-full border border-base-border bg-base-surface px-3 py-1.5 text-sm text-base-white hover:border-brand-orange hover:text-brand-orange"
                    >
                      {b}
                    </Link>
                  ))}
                </div>
                <p className="mt-3 text-xs text-base-muted">
                  Podés escribir el nombre, la marca, el código o solo lo que necesitás (por ejemplo &ldquo;foco led&rdquo; o
                  &ldquo;aceite motul&rdquo;).
                </p>
              </div>
            ) : (
              <>
                {cargando && productos.length === 0 && (
                  <p className="p-3 text-sm text-base-muted">Buscando…</p>
                )}
                {!cargando && productos.length === 0 && categorias.length === 0 && (
                  <p className="p-3 text-sm text-base-muted">
                    No encontramos productos para &ldquo;{texto}&rdquo;. Probá con menos palabras o tocá Enter para ver más opciones.
                  </p>
                )}
                {categorias.length > 0 && (
                  <div className="flex flex-wrap gap-2 p-2">
                    {categorias.map((c) => (
                      <Link
                        key={c.slug}
                        href={`/categoria/${c.slug}`}
                        onClick={() => setAbierto(false)}
                        className="rounded-full bg-brand-orange/10 px-3 py-1.5 text-sm font-semibold text-brand-orange hover:bg-brand-orange/20"
                      >
                        Ver categoría {c.nombre}
                      </Link>
                    ))}
                  </div>
                )}
                {aproximado && productos.length > 0 && (
                  <p className="px-3 pb-1 pt-2 text-xs text-base-muted">Resultados parecidos a lo que escribiste</p>
                )}
                <ul>
                  {productos.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/producto/${p.slug}`}
                        onClick={() => setAbierto(false)}
                        className="flex items-center gap-3 rounded-xl p-2 hover:bg-base-surface"
                      >
                        <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-base-surface">
                          {p.imagen_principal_url && (
                            <Image
                              src={p.imagen_principal_url}
                              alt=""
                              fill
                              sizes="48px"
                              className="object-contain"
                            />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-sm text-base-white">{p.nombre}</span>
                          {p.marca_nombre && <span className="text-xs text-base-muted">{p.marca_nombre}</span>}
                        </span>
                        <span className="shrink-0 text-sm font-semibold text-brand-orange">
                          {formatPrecio(p.precio_vigente)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link
                  href={`/buscar?q=${encodeURIComponent(texto)}`}
                  onClick={() => setAbierto(false)}
                  className="mt-1 block rounded-xl p-3 text-center text-sm font-semibold text-brand-orange hover:bg-base-surface"
                >
                  Ver todos los resultados para &ldquo;{texto}&rdquo;
                </Link>
              </>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
