// Golden Reference Library for CHAD A.V.S generated Android apps (Kotlin 1.9.22 + Compose BOM 2023.10.01)
export const KOTLIN_CHEAT_REF = [
  "VERIFIED CHAD API SIGNATURES (use EXACTLY as shown):",
  "- ChadCrystalTheme(content: @Composable () -> Unit)",
  "- CrystalTopBar(title: String, subtitle: String? = null) // shows CHAD crest + CHAD A.V.S badge",
  "- CrystalCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit)",
  "- CrystalSurfaceBackground(content: @Composable ColumnScope.() -> Unit)",
  "- ChadColors: Bg, Surface, Card, CardGlow, Emerald, EmeraldDeep, Cyan, Border, Text, TextMuted, CrystalSheen",
  "MANDATORY IMPORTS (never import bare packages like 'import android.content' or 'import org.json'):",
  "- DataStore: androidx.datastore.preferences.preferencesDataStore, androidx.datastore.preferences.core.edit, androidx.datastore.preferences.core.stringPreferencesKey, androidx.datastore.preferences.core.Preferences",
  "- Flow: kotlinx.coroutines.flow.first, kotlinx.coroutines.flow.map, kotlinx.coroutines.flow.StateFlow, kotlinx.coroutines.flow.MutableStateFlow, kotlinx.coroutines.flow.asStateFlow",
  "- Compose state: androidx.compose.runtime.getValue, androidx.compose.runtime.setValue",
  "- Never call R.* resources. Never use Toast.makeText as a fake stub for real Android features."
].join("\n");
