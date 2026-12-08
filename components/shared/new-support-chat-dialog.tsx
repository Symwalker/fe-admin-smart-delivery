import { useState, useMemo } from "react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Plus, Search, Store, Bike, Loader2 } from "lucide-react";
import { useRidersList, useVendorsList } from "@/hooks/use-foodgo";
import { useCreateSupportConversation } from "@/hooks/use-chat";

export function NewSupportChatDialog({
  onChatCreated,
}: {
  onChatCreated?: (convId: string) => void;
}) {
  const t = useTranslations("admin.chat");
  const tCommon = useTranslations("admin.common");

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const { data: ridersData, isLoading: isLoadingRiders } = useRidersList();
  const { data: vendorsData, isLoading: isLoadingVendors } = useVendorsList();

  const createChat = useCreateSupportConversation();

  const users = useMemo(() => {
    const list: Array<{ id: string; name: string; role: string; type: "rider" | "vendor" }> = [];

    if (ridersData?.items) {
      for (const r of ridersData.items) {
        if (r.userId) {
          list.push({ id: r.userId, name: r.fullName ?? "Rider", role: "rider", type: "rider" });
        }
      }
    }

    if (vendorsData?.items) {
      for (const v of vendorsData.items) {
        if (v.userId) {
          list.push({ id: v.userId, name: v.name ?? "Vendor", role: "vendor", type: "vendor" });
        }
      }
    }

    const q = search.trim().toLowerCase();
    if (!q) return list;

    return list.filter(
      (u) => u.name?.toLowerCase().includes(q) || u.role.toLowerCase().includes(q)
    );
  }, [ridersData, vendorsData, search]);

  const handleCreate = async (userId: string, userName: string, userRole: string) => {
    try {
      const conv = await createChat.mutateAsync({
        targetUserId: userId,
        targetUserName: userName,
        targetUserRole: userRole,
      });
      setOpen(false);
      setSearch("");
      if (onChatCreated) onChatCreated(conv.id);
    } catch (e) {
      console.error("Failed to create chat", e);
    }
  };

  const getInitials = (name: string) =>
    name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase();

  const isLoading = isLoadingRiders || isLoadingVendors;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-2 shadow-sm font-semibold" variant="default">
          <Plus className="h-4 w-4" />
          {t("newChat", { fallback: "New Chat" })}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md max-h-[80vh] flex flex-col p-0">
        <DialogHeader className="px-6 py-4 border-b border-border shrink-0">
          <DialogTitle>{t("newChat", { fallback: "Start New Chat" })}</DialogTitle>
          <DialogDescription className="sr-only">
            Search for a user to start a new support conversation.
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-3 border-b border-border shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={tCommon("search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        <ScrollArea className="flex-1 min-h-[300px]">
          {isLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : users.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground text-sm">
              {tCommon("noResults", { fallback: "No users found" })}
            </div>
          ) : (
            <div className="p-2 space-y-1">
              {users.map((user) => (
                <button
                  key={user.id}
                  onClick={() => handleCreate(user.id, user.name, user.role)}
                  disabled={createChat.isPending}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-[var(--radius)] hover:bg-muted/50 transition-colors text-start"
                >
                  <Avatar className="h-9 w-9 shrink-0">
                    <AvatarFallback className="bg-primary/10 text-primary font-medium text-xs">
                      {getInitials(user.name || user.role)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{user.name}</p>
                    <div className="flex items-center gap-1.5 mt-0.5 text-xs text-muted-foreground capitalize">
                      {user.type === "vendor" ? (
                        <Store className="h-3 w-3" />
                      ) : (
                        <Bike className="h-3 w-3" />
                      )}
                      {user.role}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
