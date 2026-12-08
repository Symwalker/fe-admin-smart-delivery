import { getTranslations } from "next-intl/server";
import { Metadata } from "next";
import MapWrapper from "./MapWrapper";

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "admin" });
  return {
    title: `${t("nav.areasMap")} | FoodGo`,
  };
}

export default function AreasMapPage() {
  return (
    <div className="flex h-[calc(100vh-100px)] w-full gap-4 p-4">
      <MapWrapper />
    </div>
  );
}
