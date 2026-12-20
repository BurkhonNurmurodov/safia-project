import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Mail, ShieldCheck, AlertTriangle, KeyRound } from "lucide-react";
import api from "../../utils/api";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import { useMailText, fill } from "./mailText";
import { QK, mailErr, guessAddress } from "./mailUtil";

const input = "w-full h-[44px] px-3.5 rounded-xl text-[16px] md:text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

/**
 * The first screen: one address, one password, one button. The address is
 * guessed from the person's name (mail.safiacorp.uz names mailboxes
 * «Surname.Name@»), so most people type only the password. When the stored
 * password stopped working (`account.status` = auth_failed) the same card asks
 * for the new one, with the address kept.
 */
export default function MailConnect({ state, fullName }) {
  const T = useMailText();
  const qc = useQueryClient();
  const again = state?.account && state.account.status !== "ok";
  const guessed = again ? state.account.email : guessAddress(fullName, state?.domain);
  const [email, setEmail] = useState(guessed);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const go = useMutation({
    mutationFn: () => api.post("/api/mailing/connect", { email: email.trim(), password, name: fullName || null })
      .then((r) => r.data),
    onSuccess: (res) => {
      setPassword("");
      qc.setQueryData(QK.state, (old) => (old ? { ...old, account: res.account } : old));
      qc.invalidateQueries({ queryKey: ["mailing"] });
    },
    onError: (e) => setError(mailErr(e, T)),
  });

  // A different address: the stored one goes first (one mailbox per profile).
  const drop = useMutation({
    mutationFn: () => api.post("/api/mailing/disconnect").then((r) => r.data),
    onSuccess: () => {
      setEmail(guessAddress(fullName, state?.domain));
      qc.setQueryData(QK.state, (old) => (old ? { ...old, account: null } : old));
    },
    onError: (e) => setError(mailErr(e, T)),
  });

  const notReady = state?.ready === false;
  const canGo = email.trim() && password && !go.isPending;
  const submit = (e) => {
    e.preventDefault();
    if (!canGo) return;
    setError("");
    go.mutate();
  };

  return (
    <div className="mx-auto w-full max-w-[440px] pt-2 md:pt-10">
      <form onSubmit={submit} className="rounded-2xl p-5 sm:p-7 space-y-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <div className="flex flex-col items-center text-center gap-3">
          <span className="w-14 h-14 rounded-2xl grid place-items-center"
            style={{ background: again ? "rgba(234,179,8,0.14)" : "rgba(6,182,212,0.14)", color: again ? "#ca8a04" : "#0891b2" }}>
            {again ? <KeyRound size={26} aria-hidden /> : <Mail size={26} aria-hidden />}
          </span>
          <div>
            <h2 className="text-lg font-semibold" style={{ color: "var(--text-1)" }}>
              {again ? T.connect.againTitle : T.connect.title}
            </h2>
            <p className="text-sm mt-1" style={{ color: "var(--text-2)" }}>
              {again ? fill(T.connect.againSub, { email: state.account.email }) : fill(T.connect.sub, { domain: state?.domain || "" })}
            </p>
          </div>
        </div>

        {notReady && (
          <div className="flex gap-2.5 px-3.5 py-3 rounded-xl text-sm" role="status"
            style={{ background: "rgba(234,179,8,0.10)", color: "var(--text-1)", border: "1px solid rgba(234,179,8,0.35)" }}>
            <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" style={{ color: "#ca8a04" }} aria-hidden />
            <span>{T.connect.notReady}</span>
          </div>
        )}

        <FormField label={T.connect.email} hint={!again && guessed && email === guessed ? T.connect.guess : undefined}>
          <input className={input} style={inputStyle} type="email" inputMode="email" autoComplete="username"
            autoCapitalize="off" spellCheck={false} value={email} readOnly={again}
            onChange={(e) => { setEmail(e.target.value); setError(""); }}
            placeholder={`name@${state?.domain || ""}`} aria-label={T.connect.email} />
        </FormField>
        <FormField label={T.connect.password} error={error || undefined}>
          <input className={input} style={inputStyle} type="password" autoComplete="current-password"
            value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }}
            aria-label={T.connect.password} aria-invalid={!!error} autoFocus={again} />
        </FormField>

        <Button type="submit" variant="primary" size="lg" className="w-full justify-center" disabled={!canGo}
          loading={go.isPending}>
          {T.connect.go}
        </Button>
        {again && (
          <Button type="button" variant="ghost" className="w-full justify-center" disabled={drop.isPending}
            loading={drop.isPending} onClick={() => drop.mutate()}>
            {T.connect.other}
          </Button>
        )}

        <div className="flex gap-2.5 text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>
          <ShieldCheck size={15} className="flex-shrink-0 mt-0.5" aria-hidden />
          <span>{T.connect.privacy}</span>
        </div>
      </form>
    </div>
  );
}
