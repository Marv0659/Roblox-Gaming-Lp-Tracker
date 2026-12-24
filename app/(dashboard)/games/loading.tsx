import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-4 py-6 sm:px-6">
      <Skeleton className="h-20 w-full max-w-md rounded-2xl" />
      <Skeleton className="h-[640px] rounded-3xl" />
    </div>
  );
}
