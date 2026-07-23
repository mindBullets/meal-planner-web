import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Login } from "./routes/Login";
import { RecoveryPage } from "./routes/Recovery";
import { AppShell } from "./routes/AppShell";
import { RequireAuth, RequireKitchen, Splash } from "./routes/guards";

// Route pages are code-split so the initial load stays small; each chunk loads
// on first navigation. Named exports are adapted to the default React.lazy wants.
const Onboarding = lazy(() =>
  import("./routes/Onboarding").then((m) => ({ default: m.Onboarding }))
);
const JoinLinkPage = lazy(() =>
  import("./routes/JoinLink").then((m) => ({ default: m.JoinLinkPage }))
);
const PlanPage = lazy(() =>
  import("./routes/Plan").then((m) => ({ default: m.PlanPage }))
);
const SwapRecipePage = lazy(() =>
  import("./routes/SwapRecipe").then((m) => ({ default: m.SwapRecipePage }))
);
const GroceryPage = lazy(() =>
  import("./routes/Grocery").then((m) => ({ default: m.GroceryPage }))
);
const RecipesPage = lazy(() =>
  import("./routes/Recipes").then((m) => ({ default: m.RecipesPage }))
);
const AddRecipePage = lazy(() =>
  import("./routes/AddRecipe").then((m) => ({ default: m.AddRecipePage }))
);
const ImportRecipePage = lazy(() =>
  import("./routes/ImportRecipe").then((m) => ({ default: m.ImportRecipePage }))
);
const ImportPdfPage = lazy(() =>
  import("./routes/ImportPdf").then((m) => ({ default: m.ImportPdfPage }))
);
const RecipeDetailPage = lazy(() =>
  import("./routes/RecipeDetail").then((m) => ({ default: m.RecipeDetailPage }))
);
const SettingsPage = lazy(() =>
  import("./routes/Settings").then((m) => ({ default: m.SettingsPage }))
);
const InvitePage = lazy(() =>
  import("./routes/Invite").then((m) => ({ default: m.InvitePage }))
);
const JoinKitchenPage = lazy(() =>
  import("./routes/JoinKitchen").then((m) => ({ default: m.JoinKitchenPage }))
);
const MemberPreferencesPage = lazy(() =>
  import("./routes/MemberPreferences").then((m) => ({
    default: m.MemberPreferencesPage,
  }))
);
const MemberMacrosPage = lazy(() =>
  import("./routes/MemberMacros").then((m) => ({ default: m.MemberMacrosPage }))
);
const WeightLogPage = lazy(() =>
  import("./routes/WeightLog").then((m) => ({ default: m.WeightLogPage }))
);

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<Splash />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          {/* Public password-reset landing — catches the PASSWORD_RECOVERY link. */}
          <Route path="/recovery" element={<RecoveryPage />} />
          {/* Public invite-link landing — stores the code, then routes by auth state. */}
          <Route path="/join" element={<JoinLinkPage />} />

          {/* Signed in, kitchen not required. */}
          <Route element={<RequireAuth />}>
            <Route path="/onboarding" element={<Onboarding />} />
          </Route>

          {/* Signed in + at least one kitchen. */}
          <Route element={<RequireKitchen />}>
            <Route element={<AppShell />}>
              <Route path="/" element={<Navigate to="/plan" replace />} />
              <Route path="/plan" element={<PlanPage />} />
              <Route path="/plan/grocery" element={<GroceryPage />} />
              <Route path="/plan/:slot/swap" element={<SwapRecipePage />} />
              <Route path="/recipes" element={<RecipesPage />} />
              <Route path="/recipes/new" element={<AddRecipePage />} />
              <Route path="/recipes/import" element={<ImportRecipePage />} />
            <Route path="/recipes/import-pdf" element={<ImportPdfPage />} />
              <Route path="/recipes/:recipeId" element={<RecipeDetailPage />} />
            <Route path="/recipes/:recipeId/edit" element={<AddRecipePage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route
                path="/settings/members"
                element={<Navigate to="/settings" replace />}
              />
              <Route
                path="/settings/members/:memberId"
                element={<MemberPreferencesPage />}
              />
              <Route
                path="/settings/members/:memberId/macros"
                element={<MemberMacrosPage />}
              />
              <Route
                path="/settings/members/:memberId/weight"
                element={<WeightLogPage />}
              />
              <Route path="/settings/invite" element={<InvitePage />} />
              <Route path="/settings/join" element={<JoinKitchenPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
