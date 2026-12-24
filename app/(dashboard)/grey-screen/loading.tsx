import { Skeleton } from "@/components/ui/skeleton";

export default function GreyScreenLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      <Skeleton className="h-[380px] rounded-3xl" />
      <div className="grid gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_400px]">
        <Skeleton className="h-[480px] rounded-3xl" />
        <Skeleton className="h-[360px] rounded-3xl" />
      </div>
    </div>
  );
}
