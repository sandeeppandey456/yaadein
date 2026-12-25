import { Tabs } from "expo-router";
import { AuthProvider } from "@/lib/auth";
import { theme } from "@/lib/theme";

export default function Layout() {
  return (
    <AuthProvider>
      <Tabs screenOptions={{
        headerStyle: { backgroundColor: theme.cream },
        headerTitleStyle: { color: theme.ink },
        tabBarStyle: { backgroundColor: theme.paper },
        tabBarActiveTintColor: theme.accent,
      }}>
        <Tabs.Screen name="index" options={{ title: "Yaadein", tabBarLabel: "Home" }} />
        <Tabs.Screen name="journey" options={{ title: "Journey" }} />
        <Tabs.Screen name="record" options={{ title: "Record" }} />
        <Tabs.Screen name="book" options={{ title: "My Book" }} />
      </Tabs>
    </AuthProvider>
  );
}
