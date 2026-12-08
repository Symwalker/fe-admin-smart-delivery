"use client";

import { useEffect } from "react";
import { useLayout } from "@/contexts/layout-context";
import { DynamicLayout } from "@/components/layout/dynamic-layout";
import { FoodgoDashboard } from "./components/foodgo-dashboard";

export default function FoodgoPage() {
  const { setLayoutType } = useLayout();
  useEffect(() => {
    setLayoutType("dashboard");
  }, [setLayoutType]);

  return (
    <DynamicLayout>
      <FoodgoDashboard />
    </DynamicLayout>
  );
}
