import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { QueryClient } from "@tanstack/react-query";
import { Providers } from "./Providers";
import App from "./App";

export function renderDirectory(path) {
  return renderToString(
    <Providers client={new QueryClient()}>
      <StaticRouter location={path}>
        <App />
      </StaticRouter>
    </Providers>,
  );
}
