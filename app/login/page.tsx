import { LoginForm } from "@/components/auth/login-form";
import { GiLogo } from "@/components/terminal/core/gi-logo";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Entrar | Gi Terminal" };

export default function LoginPage() {
  return (
    <main className="grid min-h-screen bg-gi-paper lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* Brand panel: Rio's financial district under the aubergine. The photo is blended in
          luminosity mode so it takes the panel's hue (a duotone), and a gradient darkens the
          lower half where the headline sits. Collapses to a band on phones. */}
      <section className="relative flex flex-col justify-between overflow-hidden bg-[var(--color-panel)] px-6 py-6 text-[var(--color-panel-ink)] lg:px-12 lg:py-10">
        <picture className="pointer-events-none absolute inset-0">
          <source
            type="image/webp"
            srcSet="/login-rio-900.webp 900w, /login-rio-1600.webp 1600w"
            sizes="(min-width: 1024px) 42vw, 100vw"
          />
          <img
            src="/login-rio-1600.jpg"
            alt=""
            aria-hidden="true"
            decoding="async"
            fetchPriority="high"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[62%_center] opacity-70 mix-blend-luminosity"
          />
        </picture>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 [background:linear-gradient(to_top,var(--color-panel)_8%,color-mix(in_srgb,var(--color-panel)_78%,transparent)_45%,color-mix(in_srgb,var(--color-panel)_30%,transparent)_100%)]"
        />
        <div className="relative flex items-center gap-3">
          <GiLogo size={40} />
          <span className="font-nav text-[19px] font-semibold tracking-tight [font-stretch:88%]">
            Gi Terminal
          </span>
        </div>

        <div className="relative hidden max-w-md lg:block">
          <h1 className="font-nav text-[40px] font-semibold leading-[1.05] tracking-tight [font-stretch:88%]">
            O mercado brasileiro, lido em segundos.
          </h1>
          <span
            className="mt-4 block h-[3px] w-12 rounded-pill bg-gi-panel-accent"
            aria-hidden="true"
          />
          <p className="mt-4 text-[16px] leading-relaxed text-[var(--color-panel-muted)]">
            Juros, câmbio, bolsas e fluxo de capital numa única tela, em português.
          </p>
        </div>

        <p className="relative hidden text-[13px] text-[var(--color-panel-muted)] lg:block">
          Acesso restrito a colaboradores autorizados. Sessões protegidas e registradas.
        </p>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[380px]">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
