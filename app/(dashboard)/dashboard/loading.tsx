import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      <Skeleton className="h-[560px] rounded-3xl" />
      <div className="grid gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_340px]">
        <Skeleton className="h-[640px] rounded-3xl" />
        <Skeleton className="h-[640px] rounded-3xl" />
      </div>
    </div>
  );
}
