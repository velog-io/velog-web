import { measurementId } from "../lib/gtag";

export type GateReason = "country" | "rate_limit" | "blocked";

export function gateAnalytics(reason: GateReason, country?: string | null, observation?: string) {
  const id = measurementId();
  const code = country && /^[A-Z]{2}$/.test(country) ? country : "unknown";
  const event = reason === "blocked" ? "rate_limit_blocked" : reason + "_challenge_shown";
  // A client navigation may fetch the challenge first and then navigate to it.
  // Deduplicate refreshes locally. The marker is never passed to GA.
  const observe = observation && /^[a-f0-9]{16}$/.test(observation) ? `
try {
  if (sessionStorage.getItem('velog:gate-observation') !== '${observation}') {
    sessionStorage.setItem('velog:gate-observation', '${observation}');
    gtag('event', 'rate_limit_would_block', {gate_country:gateCountry});
  }
} catch {}` : "";
  // These standalone documents do not load the app. Keep their URL and referrer out of GA.
  return `<script async referrerpolicy="no-referrer" src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>
<script>
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${id}', {send_page_view:false, page_location:location.origin + '/__challenge', page_referrer:''});
const gateCountry = '${code}';
gtag('event', '${event}', {gate_country:gateCountry});${observe}
</script>`;
}
