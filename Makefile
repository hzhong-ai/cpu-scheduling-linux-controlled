.PHONY: bench

bench:
	g++ -std=c++17 -O2 -pthread bench.cpp -o bench_tmp
	./bench_tmp
	rm -f bench_tmp
