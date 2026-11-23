CXX = g++
CXXFLAGS = -O3 -Wall -std=c++17 -Iinclude

SRCS = src/process.cpp src/scheduler.cpp src/fcfs.cpp src/queue_scheduler.cpp src/priority.cpp src/lottery.cpp src/parser.cpp src/main.cpp
OBJS = $(SRCS:.cpp=.o)
TARGET = scheduler

all: $(TARGET) lab4

$(TARGET): $(OBJS)
	$(CXX) $(CXXFLAGS) -o $@ $^

lab4: $(TARGET)
	cp $(TARGET) lab4

src/%.o: src/%.cpp
	$(CXX) $(CXXFLAGS) -c $< -o $@

clean:
	rm -f src/*.o $(TARGET) lab4

test: all
	@echo "Running FCFS Trace test..."
	./scheduler < testcases/01a-input.txt
	@echo "Running FCFS Stats test..."
	./scheduler < testcases/01b-input.txt
	@echo "Running Queue (RR) Trace test..."
	./scheduler < testcases/02a-input.txt
	@echo "Running Lottery test..."
	./scheduler < testcases/lottery_input.txt

.PHONY: all clean test
