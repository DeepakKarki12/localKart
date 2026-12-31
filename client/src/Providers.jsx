import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./context/AuthContext";
import { CommerceProvider } from "./context/CommerceContext";
import { LanguageProvider } from "./i18n/LanguageContext";

export function Providers({ client, children }) {
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <LanguageProvider>
          <CommerceProvider>{children}</CommerceProvider>
        </LanguageProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
