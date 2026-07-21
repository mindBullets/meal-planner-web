import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Login } from "./routes/Login";
import { Onboarding } from "./routes/Onboarding";
import { AppShell } from "./routes/AppShell";
import { RequireAuth, RequireKitchen } from "./routes/guards";
import { PlanPage } from "./routes/Plan";
import { SwapRecipePage } from "./routes/SwapRecipe";
import { GroceryPage } from "./routes/Grocery";
import { RecipesPage } from "./routes/Recipes";
import { AddRecipePage } from "./routes/AddRecipe";
import { ImportRecipePage } from "./routes/ImportRecipe";
import { RecipeDetailPage } from "./routes/RecipeDetail";
import { SettingsPage } from "./routes/Settings";
import { InvitePage } from "./routes/Invite";
import { JoinKitchenPage } from "./routes/JoinKitchen";
import { MembersPage } from "./routes/Members";
import { MemberPreferencesPage } from "./routes/MemberPreferences";
import { MemberMacrosPage } from "./routes/MemberMacros";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />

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
            <Route path="/recipes/:recipeId" element={<RecipeDetailPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/settings/members" element={<MembersPage />} />
            <Route
              path="/settings/members/:memberId"
              element={<MemberPreferencesPage />}
            />
            <Route
              path="/settings/members/:memberId/macros"
              element={<MemberMacrosPage />}
            />
            <Route path="/settings/invite" element={<InvitePage />} />
            <Route path="/settings/join" element={<JoinKitchenPage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
