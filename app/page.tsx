import TerminalApp from "@/components/terminal/layout/terminal-app";
import { Provider } from "jotai";
import { QueryClientProvider } from "../components/terminal/providers/query-client-provider";

export default function Home() {
  return (
    <Provider>
      <QueryClientProvider>
        <TerminalApp />
      </QueryClientProvider>
    </Provider>
  );
}
