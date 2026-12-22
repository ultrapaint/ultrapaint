import {
  Pagination,
  PaginationEllipsis,
  PaginationFirst,
  PaginationItem,
  PaginationLast,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "../../components/ui/pagination.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const Pages = ({
  disabled,
  ends = false,
  page,
}: {
  disabled?: boolean;
  ends?: boolean;
  page: number;
}) => (
  <Pagination
    aria-label="Results"
    className="justify-start"
    defaultPage={page}
    disabled={disabled}
    pageCount={10}
  >
    <PaginationList>
      {({ items }) => (
        <>
          {ends ? (
            <PaginationItem>
              <PaginationFirst />
            </PaginationItem>
          ) : null}
          <PaginationItem>
            <PaginationPrevious />
          </PaginationItem>
          {items.map((item) => (
            <PaginationItem key={item}>
              {typeof item === "number" ? (
                <PaginationLink page={item} />
              ) : (
                <PaginationEllipsis />
              )}
            </PaginationItem>
          ))}
          <PaginationItem>
            <PaginationNext />
          </PaginationItem>
          {ends ? (
            <PaginationItem>
              <PaginationLast />
            </PaginationItem>
          ) : null}
        </>
      )}
    </PaginationList>
  </Pagination>
);

export default () => (
  <>
    <Specimen className="w-96" name="At the first page">
      <Pages page={1} />
    </Specimen>
    <Specimen className="w-96" name="In the middle, with the ends">
      <Pages ends page={5} />
    </Specimen>
    <Specimen className="w-96" name="Disabled">
      <Pages disabled page={2} />
    </Specimen>
    {FORCED.map(({ force, name }) => (
      <Specimen className="w-24" key={name} name={name}>
        <Pagination
          aria-label="Results"
          className="justify-start"
          pageCount={2}
        >
          <PaginationList>
            {() => (
              <PaginationItem>
                <PaginationLink data-force={force} page={2} />
              </PaginationItem>
            )}
          </PaginationList>
        </Pagination>
      </Specimen>
    ))}
  </>
);
