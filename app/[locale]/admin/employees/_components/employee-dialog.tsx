"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useCreateEmployee, useUpdateEmployee, type AdminEmployee } from "@/hooks/use-foodgo";
import { EMPLOYEE_SCREEN_OPTIONS } from "@/lib/auth/portal-roles";

interface EmployeeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: AdminEmployee | null;
}

const AVAILABLE_SCREENS = EMPLOYEE_SCREEN_OPTIONS;

export default function EmployeeDialog({ open, onOpenChange, employee }: EmployeeDialogProps) {
  const t = useTranslations("admin.employees");
  const tCommon = useTranslations("admin.common");

  const [showPassword, setShowPassword] = useState(false);

  const isEditing = !!employee;

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      mobileNumber: "",
      employeeType: "",
      permissions: [] as string[],
    },
  });

  const watchPermissions = watch("permissions");

  const createMutation = useCreateEmployee();
  const updateMutation = useUpdateEmployee();

  useEffect(() => {
    if (open) {
      if (employee) {
        reset({
          firstName: employee.firstName,
          lastName: employee.lastName,
          email: employee.email,
          password: "",
          mobileNumber: employee.mobileNumber || "",
          employeeType: employee.employeeType || "",
          permissions: employee.permissions || [],
        });
      } else {
        reset({
          firstName: "",
          lastName: "",
          email: "",
          password: "",
          mobileNumber: "",
          employeeType: "",
          permissions: [],
        });
      }
    }
  }, [open, employee, reset]);

  const togglePermission = (screenId: string) => {
    const current = watchPermissions || [];
    if (current.includes(screenId)) {
      setValue(
        "permissions",
        current.filter((p) => p !== screenId),
        { shouldDirty: true }
      );
    } else {
      setValue("permissions", [...current, screenId], { shouldDirty: true });
    }
  };

  const onSubmit = async (data: any) => {
    try {
      if (isEditing) {
        const payload: any = {
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          mobileNumber: data.mobileNumber,
          employeeType: data.employeeType,
          permissions: data.permissions,
        };
        if (data.password) {
          payload.password = data.password;
        }
        await updateMutation.mutateAsync({ id: employee.id, ...payload });
        toast.success("Employee updated successfully");
      } else {
        await createMutation.mutateAsync({
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          password: data.password || "Foodgo@123", // fallback simple password if empty
          mobileNumber: data.mobileNumber,
          employeeType: data.employeeType,
          permissions: data.permissions,
        });
        toast.success("Employee created successfully");
      }
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Something went wrong");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <form onSubmit={handleSubmit(onSubmit)}>
          <DialogHeader>
            <DialogTitle>{isEditing ? t("editEmployee") : t("addNew")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>First Name</Label>
                <Input {...register("firstName", { required: true })} placeholder="First name" />
              </div>
              <div className="space-y-2">
                <Label>Last Name</Label>
                <Input {...register("lastName", { required: true })} placeholder="Last name" />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Email</Label>
              <Input
                type="email"
                {...register("email", { required: true })}
                placeholder="email@example.com"
              />
            </div>

            <div className="space-y-2">
              <Label>Password {isEditing && "(Leave blank to keep current)"}</Label>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  {...register("password", {
                    required: !isEditing ? "Password is required" : false,
                    minLength: { value: 8, message: "Password must be at least 8 characters long" },
                  })}
                  placeholder="********"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="text-[10px] text-destructive">{errors.password.message as string}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Mobile Number</Label>
                <Input
                  {...register("mobileNumber", {
                    pattern: {
                      value: /^03\d{9}$/,
                      message: "Format must be 03XXXXXXXXX",
                    },
                  })}
                  maxLength={11}
                  placeholder="03XXXXXXXXX"
                />
                {errors.mobileNumber && (
                  <p className="text-[10px] text-destructive">
                    {errors.mobileNumber.message as string}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Employee Type</Label>
                <Input {...register("employeeType")} placeholder="e.g. Manager, Support" />
              </div>
            </div>

            <div className="space-y-2 mt-4">
              <Label>{t("permissionsLabel")}</Label>
              <div className="grid grid-cols-2 gap-3 mt-2 border rounded-md p-4">
                {AVAILABLE_SCREENS.map((screen) => (
                  <div key={screen.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={`perm-${screen.id}`}
                      checked={(watchPermissions || []).includes(screen.id)}
                      onCheckedChange={() => togglePermission(screen.id)}
                    />
                    <label
                      htmlFor={`perm-${screen.id}`}
                      className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                    >
                      {screen.label}
                    </label>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
              {tCommon("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
