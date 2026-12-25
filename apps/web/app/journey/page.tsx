import JourneyClient from "@/components/JourneyClient";

export default async function Journey({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const lang = (await searchParams).lang || "en";
  return <JourneyClient lang={lang} />;
}
