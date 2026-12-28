"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import UiLanguages from "@/components/UiLanguages";
import { MIN_AGE } from "@/lib/consent";
import { useT, useUiLanguage } from "@/lib/i18n";

const CONTACT = process.env.NEXT_PUBLIC_CONTACT;

/** A long text, so it lives here and not with the words of the interface. */
const NOTICE: Record<"en" | "es", [string, string[]][]> = {
  en: [
    ["In short", [
      "Gentag keeps what it needs to teach you: your account, your texts, your answers and your minutes.",
      "If you say yes, it also learns from how you use it. If you say no, everything works the same.",
      "Nothing is sold, and there is no advertising.",
    ]],
    ["What it always keeps", [
      "Your email and your password, which is stored scrambled: nobody can read it.",
      "The language you speak and the one you are learning, why, your level and your weekly goal.",
      "Your texts, cards, answers, writing, corrections, recordings, conversations with the coach and practice time. They are your progress: without them there is nothing to review.",
      "Only you can open them. Whoever runs this Gentag looks after the database, but the app never shows them to anyone else.",
    ]],
    ["What it records only if you say yes", [
      "The screens you open, the buttons you use, where you leave a lesson, how long things take and the errors you run into.",
      "Your answers, writing, corrections and conversations with the coach can then be studied, together with everyone else's and with no name on them, to find out what helps people learn. An AI may do that analysis.",
      "Never your name, email, OpenRouter key, photos, videos or voice recordings. Of your voice, only the written transcript and whether you got it right.",
      "You can change your mind whenever you like, in Me › Settings.",
    ]],
    ["The AI", [
      "Gentag's own stories, voices and exercises are already made and use no AI while you study.",
      "If you connect OpenRouter, what you ask to have corrected, translated, drawn, read aloud or transcribed goes from your device to OpenRouter and to the company behind each model, under their own terms. Your key is kept encrypted in the database, so that it works on all your devices, with a copy in each browser where you use it. Only your account can ask for it, and disconnecting it erases it.",
      "If whoever invited you pays for your AI, their key is kept encrypted in the database and in their OpenRouter account they can see how much is spent and on which models.",
    ]],
    ["What you can do", [
      "Download everything that is yours, or delete your account and everything in it, from Me › Settings. Deleting is immediate and can't be undone; it may stay in backups for up to 30 days.",
      `You need to be ${MIN_AGE} or older to use Gentag.`,
    ]],
  ],
  es: [
    ["En pocas palabras", [
      "Gentag guarda lo que necesita para enseñarte: tu cuenta, tus textos, tus respuestas y tus minutos.",
      "Si dices que sí, además aprende de cómo la usas. Si dices que no, todo funciona igual.",
      "No se vende nada y no hay publicidad.",
    ]],
    ["Lo que guarda siempre", [
      "Tu correo y tu contraseña, que se guarda cifrada de forma que nadie puede leerla.",
      "El idioma que hablas y el que aprendes, para qué, tu nivel y tu objetivo semanal.",
      "Tus textos, tarjetas, respuestas, escritos, correcciones, grabaciones, charlas con el entrenador y tiempo de práctica. Son tu progreso: sin ellos no hay nada que repasar.",
      "Solo los puedes abrir tú. Quien lleva este Gentag cuida de la base de datos, pero la app no se los enseña a nadie más.",
    ]],
    ["Lo que registra solo si dices que sí", [
      "Las pantallas que abres, los botones que usas, dónde dejas una lección, cuánto tardan las cosas y los errores que te salen.",
      "Tus respuestas, escritos, correcciones y charlas con el entrenador se pueden estudiar entonces, junto con los de los demás y sin nombre, para saber qué ayuda a aprender. Ese análisis puede hacerlo una IA.",
      "Nunca tu nombre, tu correo, tu clave de OpenRouter, tus fotos, tus vídeos ni tus grabaciones de voz. De tu voz, solo la transcripción escrita y si acertaste.",
      "Puedes cambiar de idea cuando quieras, en Yo › Ajustes.",
    ]],
    ["La IA", [
      "Los cuentos, las voces y los ejercicios de Gentag ya están hechos, y no usan IA mientras estudias.",
      "Si conectas OpenRouter, lo que pidas corregir, traducir, dibujar, leer en voz alta o transcribir va de tu dispositivo a OpenRouter y a la empresa de cada modelo, con sus propias condiciones. Tu clave se guarda cifrada en la base de datos, para que valga en todos tus dispositivos, con una copia en cada navegador donde la usas. Solo la puede pedir tu cuenta, y al desconectarla se borra.",
      "Si quien te invitó paga tu IA, su clave se guarda cifrada en la base de datos, y en su cuenta de OpenRouter puede ver cuánto se gasta y con qué modelos.",
    ]],
    ["Lo que puedes hacer", [
      "Descargar todo lo tuyo, o borrar tu cuenta y todo lo que contiene, desde Yo › Ajustes. Se borra al momento y no se puede deshacer; puede seguir en las copias de seguridad hasta 30 días.",
      `Hay que tener ${MIN_AGE} años o más para usar Gentag.`,
    ]],
  ],
};

export default function PrivacyPage() {
  const t = useT();
  const shown = useUiLanguage() === "es" ? "es" : "en";
  const router = useRouter();
  return (
    <article className="mx-auto max-w-lg space-y-7 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))]" lang={shown}>
      <header className="flex items-center gap-2">
        <button className="btn btn-ghost btn-icon -ms-2" onClick={() => (history.length > 1 ? router.back() : router.replace("/"))} aria-label={t("back")}><ArrowLeft className="size-6" /></button>
        <h1 className="h1 flex-1">{t("data.yours")}</h1>
        <UiLanguages />
      </header>
      {NOTICE[shown].map(([title, points]) => (
        <section key={title} className="space-y-2">
          <h2 className="h2">{title}</h2>
          <ul className="list-disc space-y-2 ps-5 leading-relaxed marker:text-accent">{points.map((p) => <li key={p}>{p}</li>)}</ul>
        </section>
      ))}
      <p className="text-muted">{t("data.contact")} {CONTACT ? <a className="font-bold underline" href={`mailto:${CONTACT}`}>{CONTACT}</a> : t("data.contactInviter")}</p>
    </article>
  );
}
