"use client";

import { useTranslations } from "next-intl";
import { Search, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/tailwindUtils/utils";
import { useEmployeesList, type AdminEmployee } from "@/hooks/use-foodgo";
import { useState } from "react";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import EmployeeDialog from "./_components/employee-dialog";

export default function EmployeesPage() {
  const t = useTranslations("admin.employees");
  const tCommon = useTranslations("admin.common");
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<AdminEmployee | null>(null);

  const { data, isLoading, isError } = useEmployeesList();

  const employees = (data?.items ?? []).filter((e) =>
    search
      ? e.firstName.toLowerCase().includes(search.toLowerCase()) ||
        e.lastName.toLowerCase().includes(search.toLowerCase()) ||
        e.email.toLowerCase().includes(search.toLowerCase())
      : true
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder={tCommon("search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9 h-9 w-48 text-sm bg-card"
            />
          </div>
          <Button
            size="sm"
            className="h-9 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
            onClick={() => {
              setSelectedEmployee(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            {t("addNew")}
          </Button>
        </div>
      </div>

      <EmployeeDialog open={dialogOpen} onOpenChange={setDialogOpen} employee={selectedEmployee} />

      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.name")}</TableHead>
                <TableHead className="text-start">{t("columns.email")}</TableHead>
                <TableHead className="text-start">Mobile Number</TableHead>
                <TableHead className="text-start">Employee Type</TableHead>
                <TableHead className="text-start">{t("columns.permissions")}</TableHead>
                <TableHead className="text-end">{t("columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {tCommon("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-destructive">
                    {tCommon("error")}
                  </TableCell>
                </TableRow>
              ) : employees.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                employees.map((employee) => (
                  <TableRow key={employee.id} className="hover:bg-muted/30">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0">
                          {employee.firstName[0]?.toUpperCase()}
                          {employee.lastName[0]?.toUpperCase()}
                        </div>
                        <div>
                          <p className="text-sm font-medium">
                            {employee.firstName} {employee.lastName}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs">{employee.email}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs">{employee.mobileNumber || "-"}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs">{employee.employeeType || "-"}</p>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {employee.permissions && employee.permissions.length > 0 ? (
                          employee.permissions.map((p) => (
                            <Badge
                              key={p}
                              className="text-[10px] bg-primary/10 text-primary border-primary/20 hover:bg-primary/20"
                            >
                              {p}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {t("noPermissions")}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedEmployee(employee);
                          setDialogOpen(true);
                        }}
                        className="rounded-[var(--radius-pill)] text-xs px-4 border-primary text-primary hover:bg-primary/10"
                      >
                        {t("editEmployee")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
