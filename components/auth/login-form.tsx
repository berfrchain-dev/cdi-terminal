"use client";

import { Eye, EyeOff, Loader2, LockKeyhole } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, type KeyboardEvent, useId, useState } from "react";

// Only same-site relative paths are followed after sign-in (no open redirect).
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/login")) return "/";
  return raw;
}

const MESSAGES: Record<number, string> = {
  422: "Preencha um e-mail e uma senha válidos.",
  403: "Não foi possível validar a requisição. Recarregue a página.",
};

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const ids = { email: useId(), password: useId(), remember: useId(), error: useId() };

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trackCaps = (e: KeyboardEvent<HTMLInputElement>) =>
    setCapsLock(e.getModifierState?.("CapsLock") ?? false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Requested-With": "gi-terminal" },
        body: JSON.stringify({ email: email.trim(), password, remember }),
      });
      if (res.ok) {
        setPassword("");
        router.replace(safeNext(params.get("next")));
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { detail?: unknown };
      const detail = typeof body.detail === "string" ? body.detail : null;
      setError(
        MESSAGES[res.status] ??
          detail ??
          "Serviço indisponível no momento. Tente novamente em instantes."
      );
    } catch {
      setError("Sem conexão com o servidor. Verifique sua rede e tente de novo.");
    } finally {
      setPending(false);
    }
  }

  const inputClass =
    "h-11 w-full rounded-control bg-gi-paper px-3 text-[15px] text-gi-ink shadow-[inset_0_0_0_1px_var(--color-rule-2)] outline-none transition-shadow placeholder:text-gi-muted focus-visible:shadow-[inset_0_0_0_2px_var(--color-interactive)] disabled:opacity-60";

  return (
    <form onSubmit={onSubmit} noValidate aria-describedby={error ? ids.error : undefined}>
      <h2 className="font-nav text-[28px] font-semibold tracking-tight text-gi-ink [font-stretch:88%]">
        Entrar
      </h2>
      <p className="mt-1 text-[14px] text-gi-muted">Use suas credenciais corporativas.</p>

      {error && (
        <div
          id={ids.error}
          role="alert"
          className="mt-6 rounded-control bg-[color-mix(in_oklab,var(--color-negative)_8%,transparent)] px-3 py-2.5 text-[13px] text-gi-ink shadow-[inset_3px_0_0_var(--color-negative)]"
        >
          {error}
        </div>
      )}

      <div className="mt-6 space-y-4">
        <div>
          <label htmlFor={ids.email} className="mb-1.5 block text-[13px] font-medium text-gi-ink-2">
            E-mail
          </label>
          <input
            id={ids.email}
            type="email"
            name="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={pending}
            className={inputClass}
            placeholder="nome@banco.com.br"
          />
        </div>

        <div>
          <label
            htmlFor={ids.password}
            className="mb-1.5 block text-[13px] font-medium text-gi-ink-2"
          >
            Senha
          </label>
          <div className="relative">
            <input
              id={ids.password}
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              required
              maxLength={256}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={trackCaps}
              onKeyUp={trackCaps}
              disabled={pending}
              className={`${inputClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-control text-gi-muted transition-colors hover:text-gi-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {capsLock && (
            <output className="mt-1.5 block text-[12px] text-gi-warning">
              Caps Lock está ativado.
            </output>
          )}
        </div>

        <label
          htmlFor={ids.remember}
          className="flex cursor-pointer select-none items-center gap-2 text-[13px] text-gi-ink-2"
        >
          <input
            id={ids.remember}
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            disabled={pending}
            className="h-4 w-4 accent-[var(--color-interactive)]"
          />
          Manter conectado neste dispositivo por 7 dias
        </label>
      </div>

      <button
        type="submit"
        disabled={pending || !email || !password}
        className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-control bg-gi-int font-nav text-[15px] font-semibold tracking-wide text-gi-int-ink transition-[filter,opacity] [font-stretch:92%] hover:brightness-110 active:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
      >
        {pending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            Verificando
          </>
        ) : (
          <>
            <LockKeyhole className="h-4 w-4" />
            Entrar
          </>
        )}
      </button>

      <p className="mt-8 border-t border-gi-rule pt-4 text-[12px] leading-relaxed text-gi-muted">
        Problemas para entrar? Fale com o administrador do sistema. Após 5 tentativas incorretas o
        acesso é bloqueado temporariamente.
      </p>
    </form>
  );
}
