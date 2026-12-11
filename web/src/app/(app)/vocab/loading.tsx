import styles from "../listen/_components/listening.module.css";
import { CuteMascotBanner } from "@/components/CuteStudySplash";
import VocabPageHeader from "./VocabPageHeader";
import VocabCatalogSkeleton from "./VocabCatalogSkeleton";

export default function VocabLoading() {
  return (
    <main className={styles.dashboard}>
      <div>
        <VocabPageHeader />
        <CuteMascotBanner category="vocab" className="!mt-0 !mb-5" />
        <VocabCatalogSkeleton />
      </div>
    </main>
  );
}
