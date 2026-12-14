.PHONY: all bench clean

CXX = g++
CXXFLAGS = -std=c++17 -O2 -Wall -Wextra -Ilib
DEPS = lib/process.h lib/parser.h

all: build/rr build/fcfs build/sjf build/priority build/lottery

build:
	mkdir -p build

build/rr: src/round_robin.cpp $(DEPS) | build
	$(CXX) $(CXXFLAGS) $< -o $@

build/fcfs: src/fcfs.cpp $(DEPS) | build
	$(CXX) $(CXXFLAGS) $< -o $@

build/sjf: src/sjf.cpp $(DEPS) | build
	$(CXX) $(CXXFLAGS) $< -o $@

build/priority: src/priority.cpp $(DEPS) | build
	$(CXX) $(CXXFLAGS) $< -o $@

build/lottery: src/lottery.cpp $(DEPS) | build
	$(CXX) $(CXXFLAGS) $< -o $@

bench:
	$(CXX) -std=c++17 -O2 -pthread bench.cpp -o bench_tmp
	./bench_tmp
	@echo ""
	$(CXX) $(CXXFLAGS) src/round_robin.cpp -o rr_tmp
	./rr_tmp
	rm -f bench_tmp rr_tmp

clean:
	rm -rf build bench_tmp rr_tmp
