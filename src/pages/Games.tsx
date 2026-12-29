import { useEffect } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import Index from "../../games/pages/Index";
import PowerHour from "../../games/pages/PowerHour";
import KingsCup from "../../games/pages/KingsCup";
import PartnerTournament from "../../games/pages/BeerBall";
import Drunkopoly from "../../games/pages/Drunkopoly";
import Messages from "../../games/pages/Messages";
import Blackjack from "../../games/pages/Blackjack";
import Rules from "../../games/pages/Rules";
import PlayerProfile from "../../games/pages/PlayerProfile";
import NotFound from "../../games/pages/NotFound";
import DrunkToaster from "../../games/components/DrunkToaster";
import DrunkErrorBoundary from "../../games/components/DrunkErrorBoundary";
import { useTrackPage, type TrackedPage } from "../../games/lib/drunkAnalytics";
import "../../games/index.css";


const Games = () => {
  const { pathname } = useLocation();
  const inDrunkopoly = pathname.startsWith("/games/drunkopoly");

  // Drunkopoly's sub-pages are tracked here; the lobby/game screen tracks
  // itself (games/pages/Drunkopoly.tsx) since both live on one URL.
  const subPage = pathname.match(/^\/games\/drunkopoly\/(rules|messages|player)\b/)?.[1] as TrackedPage | undefined;
  useTrackPage(subPage ?? null);

  // The games are monochrome: swap the site's cyan accent for plain
  // white across every /games page. Set on <html> (not a wrapper) so portalled
  // dialogs/popovers inherit it; removed again when leaving the section.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--brand", "var(--foreground)");
    // Pin the browser chrome (iOS status bar / Safari toolbar tint) to black so
    // it never picks up the colour of a popup at the top of the screen.
    let themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const created = !themeMeta;
    const prevTheme = themeMeta?.content;
    if (!themeMeta) {
      themeMeta = document.createElement("meta");
      themeMeta.name = "theme-color";
      document.head.appendChild(themeMeta);
    }
    themeMeta.content = "#000000";
    return () => {
      root.style.removeProperty("--brand");
      if (created) themeMeta?.remove();
      else if (themeMeta && prevTheme !== undefined) themeMeta.content = prevTheme;
    };
  }, []);

  // Drunkopoly's own home screen icon and name (matching the static share
  // pages written by scripts/drunkopoly-share.cjs).
  useEffect(() => {
    if (!inDrunkopoly) return;
    const touch = document.createElement("link");
    touch.rel = "apple-touch-icon";
    touch.href = "/drunkopoly/apple-touch-icon.png";
    const name = document.createElement("meta");
    name.name = "apple-mobile-web-app-title";
    name.content = "Drunkopoly";
    document.head.append(touch, name);
    return () => {
      touch.remove();
      name.remove();
    };
  }, [inDrunkopoly]);

  useEffect(() => {
    // Set Media Session metadata for iOS media player
    try {
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'Games',
          artist: 'nathanham.com',
          artwork: [
            { src: '/drunk_logo.png', sizes: '512x512', type: 'image/png' }
          ]
        });
      }
    } catch (err) {
      console.warn('Media Session API failed:', err);
    }
  }, []);

  return (
    <div className="min-h-screen">
      {inDrunkopoly && <DrunkToaster />}
      <DrunkErrorBoundary resetKey={pathname}>
      <Routes>
        <Route index element={<Index />} />
        <Route path="drunkopoly" element={<Drunkopoly />} />
        <Route path="drunkopoly/rules" element={<Rules />} />
        <Route path="drunkopoly/messages" element={<Messages />} />
        <Route path="drunkopoly/player" element={<PlayerProfile />} />
        <Route path="drunkopoly/player/:name" element={<PlayerProfile />} />
        <Route path="blackjack" element={<Blackjack />} />
        {/* Beer Olympics removed */}
        <Route path="power-hour" element={<PowerHour />} />
        <Route path="kings-cup" element={<KingsCup />} />
        <Route path="partner-tournament" element={<PartnerTournament />} />
        <Route path="beer-ball" element={<PartnerTournament />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </DrunkErrorBoundary>
    </div>
  );
};

export default Games;
