import { Navigate, useParams } from "react-router-dom";
import { findCompany } from "../domain/companies";
import { entityMeta } from "../domain/labels";
import { useStore } from "../domain/store";
import type { EntityId } from "../domain/types";
import { CompanyAccounts, CompanyOutlook, CompanyRecentMoves, CompanyRecurring } from "../ui/CompanyOps";
import { MoveForm } from "../ui/MoveForm";
import { PageHeader } from "../ui/Page";

/** Página genérica de empresa (Picasso/PH e empresas criadas em /e/:id). */
export function Empresa({ entity: entityProp }: { entity?: EntityId }) {
  const { companyId } = useParams();
  const { state } = useStore();
  const entity = (entityProp ?? companyId ?? "") as EntityId;

  if (!entity || entity === "pessoal" || entity === "cw" || entity === "rove") {
    return <Navigate to="/eu" replace />;
  }

  const record = findCompany(state, entity);
  if (!record || record.archived) {
    return <Navigate to="/eu" replace />;
  }

  const meta = entityMeta(state, entity);

  return (
    <div className="page">
      <PageHeader title={meta.short} mark={meta.tone}>
        {meta.lede}
      </PageHeader>
      <div className="mt-8">
        <MoveForm defaultEntity={entity} />
      </div>

      <CompanyOutlook entity={entity} />
      <CompanyRecentMoves entity={entity} />
      <CompanyRecurring entity={entity} />
      <CompanyAccounts entity={entity} />
    </div>
  );
}
