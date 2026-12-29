import type { MenuItem } from "@/components/TerminalMenu";
import TerminalPage from "@/components/TerminalPage";
import { SITES } from "@/lib/sites";

// Landing page at "/": a menu of the main sites in src/lib/sites.ts, plus the
// TV remote, a plain HTML page in public/.

const TITLE = ["nathanham", ".tech"];
const OPTIONS: MenuItem[] = [
  ...SITES.filter((site) => site.group === "main"),
  { name: "Remote", path: "/remote/", standalone: true },
];

const Home = () => <TerminalPage title={TITLE} menuLabel="Sites" items={OPTIONS} />;

export default Home;
