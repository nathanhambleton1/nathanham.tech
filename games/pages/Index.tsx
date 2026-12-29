import TerminalPage from "@/components/TerminalPage";

// Games menu at "/games", in the same terminal style as the site home page.

const TITLE = ["games"];
const GAMES = [
  { name: "Drunkopoly", path: "/games/drunkopoly" },
  { name: "Blackjack", path: "/games/blackjack" },
  { name: "Power Hour", path: "/games/power-hour" },
  { name: "Partner Tournament", path: "/games/partner-tournament" },
  { name: "King's Cup", path: "/games/kings-cup" },
];

const Index = () => <TerminalPage title={TITLE} menuLabel="Games" items={GAMES} />;

export default Index;
