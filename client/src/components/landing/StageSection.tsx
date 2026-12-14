import { ArrowRight, ArrowDown, Network, BookOpen, ScanLine } from "lucide-react";
import { Sculpture } from "./Sculpture";
import { scrollToId } from "@/lib/lenis";
export function StageSection({
  signedIn,
  onPrimary,
}: {
  signedIn: boolean;
  onPrimary: () => void;
}) {
  return (
    <section
      id="method"
      className="relative isolate overflow-hidden bg-[#040a13]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 55% 65% at 76% 44%, #093e6e95,transparent), linear-gradient(160deg,#020509,#061123 80%,#04080e)",
      }}
    >
      <div
        aria-hidden
        className="absolute inset-0 -z-10 opacity-20"
        style={{
          backgroundImage: "radial-gradient(#6391b8 0.8px, transparent 1px)",
          backgroundSize: "27px 27px",
          maskImage: "linear-gradient(90deg,transparent,#000)",
        }}
      />
      <div className="mx-auto max-w-[1410px] px-6 sm:px-12 lg:px-16">
        <div className="grid items-center gap-2 pt-32 pb-6 lg:min-h-[87svh] lg:grid-cols-[1.06fr_1fr] lg:pt-24">
          <div className="z-10">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-sky-300/25 bg-sky-300/5 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[.13em] text-sky-200">
              <Network size={14} /> Research workspace
            </div>
            <h1
              className="text-[clamp(3.3rem,6.1vw,6.1rem)] leading-[1.04] tracking-[-.063em] text-white"
              style={{ fontFamily: "var(--font-sans)", fontWeight: 520 }}
            >
              Follow the
              <br />{" "}
              <em className="font-display text-[#7fdaff]" style={{ fontWeight: 390 }}>
                evidence.
              </em>
            </h1>
            <p className="mt-6 max-w-[460px] text-[17px] leading-relaxed text-slate-300">
              Search medical literature, compare papers and trace claims back to the passages that
              support them.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-5">
              <button
                className="flex items-center gap-5 rounded-full bg-sky-200 py-4 px-6 text-[15px] font-medium text-[#03192b] transition hover:bg-white"
                onClick={onPrimary}
              >
                {signedIn ? "Open workspace" : "Start research"} <ArrowRight size={18} />
              </button>
              <button
                className="inline-flex gap-2 items-center text-sm text-slate-200 hover:text-sky-200"
                onClick={() => scrollToId("agents")}
              >
                How it works <ArrowDown size={16} />
              </button>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[630px]">
            <Sculpture />
            <div
              aria-hidden
              className="absolute top-[17%] right-0 flex gap-2 rounded-xl border border-cyan-100/25 bg-[#07192dbb] px-3 py-2 text-xs text-sky-100 backdrop-blur-lg"
            >
              <BookOpen size={16} /> Literature
            </div>
            <div
              aria-hidden
              className="absolute bottom-[18%] left-0 flex gap-2 rounded-xl border border-cyan-100/25 bg-[#07192dbb] px-3 py-2 text-xs text-sky-100 backdrop-blur-lg"
            >
              <ScanLine size={16} /> Citation review
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-5 border-t border-sky-100/15 py-8 text-lg font-medium tracking-tight text-slate-300">
          <span className="font-mono text-[10px] uppercase tracking-[.18em] text-sky-200">
            Search across
          </span>
          {["PubMed", "OpenAlex", "ClinicalTrials.gov", "Your papers"].map((title) => (
            <span key={title} className="inline-flex items-center gap-2 text-base sm:text-lg">
              <i className="h-1.5 w-1.5 rounded-full bg-sky-300" />
              {title}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
