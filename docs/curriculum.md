# Bugbench curriculum

Work through the recommended order or select any exercise. Each workspace includes hints, protected review, and a personal test scaffold.

| # | Exercise | Difficulty | Time | Django concept and learning objective |
| --- | --- | --- | --- | --- |
| 1 | Draft posts appear in the public feed | Easy | 10 min | Trace a request and filter an ORM queryset |
| 2 | An unknown book ID returns a server error | Easy | 15 min | Object retrieval and HTTP 404 |
| 3 | Product search misses matches with different capitalization | Easy | 15 min | Case-insensitive ORM lookups |
| 4 | Profile edits disappear after refreshing | Easy | 15 min | Model persistence |
| 5 | Article links open the wrong article | Easy | 15 min | URL parameters and object lookup |
| 6 | Upcoming events appear in the wrong order | Easy | 15 min | Deterministic timestamp ordering |
| 7 | A product quantity can be zero or negative | Easy | 15 min | Serializer field validation |
| 8 | PATCH clears fields that were left out | Easy | 15 min | Partial serializer updates |
| 9 | Combined product filters ignore earlier selections | Medium | 15 min | QuerySet composition |
| 10 | Products repeat between consecutive pages | Medium | 15 min | Pagination offsets and stable ordering |
| 11 | Order quotes undercount multi-unit lines | Medium | 15 min | Decimal arithmetic and quantities |
| 12 | Product writes return misleading HTTP statuses | Easy | 15 min | REST status conventions |
| 13 | The order list runs a query for every customer | Medium | 25 min | Foreign-key query counts |
| 14 | Products appear more than once when several tags match | Medium | 25 min | Many-to-many joins and distinct |
| 15 | The sales dashboard counts unpaid orders | Medium | 25 min | Aggregation and empty groups |
| 16 | Deleting a category removes its products | Medium | 25 min | Foreign-key deletion policies |
| 17 | Purchase history gets slower as customers are added | Medium | 25 min | Reverse relationship prefetching |
| 18 | A failed checkout leaves orders and stock changes behind | Hard | 30 min | Atomic transactions and rollback |
| 19 | Retrying a discount reduces the total twice | Hard | 30 min | Idempotent business operations |
| 20 | Repeated cancellations add inventory twice | Hard | 30 min | State transitions and data consistency |

Personal tests run independently and never award completion. The optional Docker validator can verify the private author example against two implementations. That check detects a difference on those implementations. Review the assertions and fixtures to judge whether another test captures the intended behavior.
