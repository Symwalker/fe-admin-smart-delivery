"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useTranslations } from "next-intl";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";

type AuditItem = {
  id: number;
  occurredAt: string;
  actorType: string;
  action: string;
  entityType: string;
  entityId: string;
};

interface AuditFeedProps {
  items: AuditItem[];
  isLoading?: boolean;
  error?: string | null;
}

export function FoodgoAuditFeed({ items, isLoading, error }: AuditFeedProps) {
  const t = useTranslations("foodgo.audit");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : items.length === 0 && !isLoading ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columns.when")}</TableHead>
                  <TableHead>{t("columns.actor")}</TableHead>
                  <TableHead>{t("columns.action")}</TableHead>
                  <TableHead>{t("columns.target")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((it) => (
                  <TableRow key={it.id}>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatTime(it.occurredAt)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {it.actorType}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{it.action}</TableCell>
                    <TableCell className="text-xs">
                      <span className="text-muted-foreground capitalize">{it.entityType}</span>
                      <span className="mx-1 text-muted-foreground">/</span>
                      <span className="font-mono">{truncate(it.entityId)}</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function formatTime(iso: string): string {
  try {
    return formatTenantDateTime(iso);
  } catch {
    return iso;
  }
}

function truncate(s: string, len = 12): string {
  return s.length > len ? `${s.slice(0, len)}…` : s;
}
