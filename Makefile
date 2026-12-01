.PHONY: bench

bench:
	g++ -std=c++17 -O2 -pthread bench.cpp -o bench_tmp
	./bench_tmp
	@echo ""
	g++ -std=c++17 -O2 -Wall -Wextra -Ilib src/round_robin.cpp -o rr_tmp
	./rr_tmp
	rm -f bench_tmp rr_tmp
